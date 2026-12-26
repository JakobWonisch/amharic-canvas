"""Generate the training dataset.

For every character in fidel.LABELS and every font in --fonts-dir, renders
``--variants`` augmented ``--size`` x ``--size`` grayscale PNGs. Fonts whose
name matches a ``--val-fonts`` substring are held out for validation, which
approximates generalisation to unseen handwriting better than a random split.

Images are stored black-on-white under::

    data/generated/train/<label_idx04>/xxxx.png
    data/generated/val/<label_idx04>/xxxx.png

The loader inverts them, so tensors have ink ~ 1.0 on a 0 background — the
same convention the web app uses when preprocessing the drawing canvas.

Optionally merges the real handwriting dataset (--handwriting-dir with
train/<id>/ test/<id>/ folders) when --class-map CSV maps folder ids to
characters (columns: ``folder_id,char``).
"""

from __future__ import annotations

import argparse
import csv
import random
import shutil
import tempfile
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

from fidel import CHAR_TO_INDEX, LABELS

RENDER = 128  # scratch canvas; glyphs are drawn large then downscaled


def ink_bbox(img: Image.Image) -> tuple[int, int, int, int] | None:
    """Bounding box of dark ink on a white background."""
    return ImageChops.invert(img).getbbox()


def fit_square(img: Image.Image, size: int, rng: random.Random, margin: float) -> Image.Image:
    """Crop to ink, pad to square, center, downscale to size x size."""
    bbox = ink_bbox(img)
    if bbox is None:
        return Image.new("L", (size, size), 255)
    img = img.crop(bbox)
    w, h = img.size
    side = int(max(w, h) * (1 + margin)) + 8
    canvas = Image.new("L", (side, side), 255)
    canvas.paste(img, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def augment(img: Image.Image, rng: random.Random) -> Image.Image:
    """Random affine / thickness / noise jitter on a white-background glyph."""
    angle = rng.uniform(-14, 14)
    img = img.rotate(angle, resample=Image.BILINEAR, fillcolor=255)

    shear = rng.uniform(-0.18, 0.18)
    scale = rng.uniform(0.85, 1.12)
    img = img.transform(
        img.size,
        Image.AFFINE,
        (scale, shear, rng.uniform(-8, 8), 0, scale, rng.uniform(-8, 8)),
        resample=Image.BILINEAR,
        fillcolor=255,
    )

    roll = rng.random()
    if roll < 0.25:
        img = img.filter(ImageFilter.MinFilter(3))  # thicker strokes
    elif roll < 0.5:
        img = img.filter(ImageFilter.MaxFilter(3))  # thinner strokes
    if rng.random() < 0.3:
        img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 0.8)))

    if rng.random() < 0.5:
        arr = np.asarray(img, dtype=np.float32)
        noise = np.random.default_rng(rng.randrange(2**31)).normal(
            0, rng.uniform(4, 10), arr.shape
        )
        img = Image.fromarray(np.clip(arr + noise, 0, 255).astype(np.uint8), "L")
    return img


def render_char(ch: str, font_path: Path, rng: random.Random, font_size: int) -> Image.Image:
    font = ImageFont.truetype(str(font_path), font_size)
    img = Image.new("L", (RENDER, RENDER), 255)
    draw = ImageDraw.Draw(img)
    draw.text(
        (RENDER / 2 + rng.uniform(-6, 6), RENDER / 2 + rng.uniform(-6, 6)),
        ch,
        font=font,
        fill=0,
        anchor="mm",
    )
    return img


def font_coverage(path: Path) -> set[int]:
    try:
        cmap = TTFont(str(path), fontNumber=0).getBestCmap()
    except Exception as exc:  # noqa: BLE001 - report and skip broken fonts
        print(f"  ! cannot read {path.name}: {exc}")
        return set()
    return set(cmap) if cmap else set()


def iter_fonts(fonts_dir: Path) -> list[Path]:
    return sorted(
        p for p in fonts_dir.iterdir() if p.suffix.lower() in {".ttf", ".otf"}
    )


def generate_font_data(args: argparse.Namespace, rng: random.Random) -> int:
    val_keys = [s.strip() for s in args.val_fonts.split(",") if s.strip()]
    written = 0
    for font_path in iter_fonts(Path(args.fonts_dir)):
        coverage = font_coverage(font_path)
        split = "val" if any(k in font_path.name for k in val_keys) else "train"
        supported = [l for l in LABELS if ord(l.char) in coverage]
        if not supported:
            print(f"  ! {font_path.name}: no Ethiopic coverage, skipped")
            continue
        print(f"  {font_path.name}: {len(supported)}/{len(LABELS)} chars -> {split}")

        out_dir = Path(args.out) / split
        for label in supported:
            label_dir = out_dir / f"{label.index:04d}"
            label_dir.mkdir(parents=True, exist_ok=True)
            font_size = args.font_size + rng.randint(-6, 6)
            base = render_char(label.char, font_path, rng, font_size)
            for v in range(args.variants):
                img = fit_square(
                    augment(base, rng) if v else base,
                    args.size,
                    rng,
                    margin=rng.uniform(0.08, 0.3),
                )
                img.save(label_dir / f"{font_path.stem}_{v:03d}.png")
                written += 1

    # Every label index needs a dir (even if empty) so ImageFolder's
    # contiguous class indices stay aligned with fidel.LABELS.
    for label in LABELS:
        for split in ("train", "val"):
            (Path(args.out) / split / f"{label.index:04d}").mkdir(
                parents=True, exist_ok=True
            )
    return written


def merge_handwriting(args: argparse.Namespace) -> int:
    """Copy real handwriting samples in, remapped through --class-map."""
    if not args.handwriting_dir:
        return 0
    if not args.class_map:
        print("  ! --handwriting-dir given without --class-map; skipping")
        return 0

    with open(args.class_map, newline="", encoding="utf-8") as f:
        id_to_idx = {
            row["folder_id"].strip(): CHAR_TO_INDEX[row["char"].strip()]
            for row in csv.DictReader(f)
        }

    root, written = Path(args.handwriting_dir), 0
    for src_split, dst_split in (("train", "train"), ("test", "val")):
        for class_dir in sorted((root / src_split).glob("*")):
            idx = id_to_idx.get(class_dir.name)
            if idx is None:
                continue
            dst = Path(args.out) / dst_split / f"{idx:04d}"
            dst.mkdir(parents=True, exist_ok=True)
            for png in class_dir.glob("*.png"):
                img = Image.open(png).convert("L")
                if img.mode == "L" and np.asarray(img).mean() < 127:
                    img = ImageChops.invert(img)  # keep black-on-white convention
                img = fit_square(img, args.size, random.Random(0), margin=0.15)
                img.save(dst / f"hw_{src_split}_{png.name}")
                written += 1
    return written


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fonts-dir", default=str(Path(__file__).parent / "assets" / "fonts"))
    parser.add_argument("--out", default=str(Path(__file__).parent / "data" / "generated"))
    parser.add_argument("--size", type=int, default=64)
    parser.add_argument("--variants", type=int, default=24, help="per char per font")
    parser.add_argument("--font-size", type=int, default=80)
    parser.add_argument(
        "--val-fonts",
        default="NotoSerifEthiopic",
        help="comma-separated substrings; matching fonts become the held-out val set",
    )
    parser.add_argument("--handwriting-dir", default="")
    parser.add_argument("--class-map", default="")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    np.random.seed(args.seed)

    out = Path(args.out)
    if args.handwriting_dir:
        out_r = out.resolve()
        hw_r = Path(args.handwriting_dir).resolve()
        splits = (out_r / "train", out_r / "val")
        if hw_r == out_r or any(hw_r == s or s in hw_r.parents for s in splits):
            raise SystemExit("--out train/val splits must not overlap --handwriting-dir")

    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out, prefix=".tmp_") as tmp:
        args.out = tmp
        n = generate_font_data(args, rng)
        n += merge_handwriting(args)
        for split in ("train", "val"):
            dst = out / split
            shutil.rmtree(dst, ignore_errors=True)
            (Path(tmp) / split).rename(dst)
    print(f"done: {n} images -> {out}")


if __name__ == "__main__":
    main()
