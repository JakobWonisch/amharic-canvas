"""Download training assets: Ethiopic fonts and the handwriting dataset.

Fonts land in ``assets/fonts/``; additional .ttf/.otf files can simply be
dropped into that directory or fetched with ``--font-url``.

The handwriting dataset (Yaredoffice/geez-characters, Apache-2.0) is a zip of
32x32 grayscale PNGs in per-class folders numbered 0..286. The publisher does
not document which folder id maps to which character, so the images are only
usable for training if you supply a ``--class-map`` CSV with columns
``folder_id,char`` to ``generate_dataset.py``.
"""

from __future__ import annotations

import argparse
import zipfile
from pathlib import Path

import requests

ASSETS_DIR = Path(__file__).resolve().parent / "assets"
FONTS_DIR = ASSETS_DIR / "fonts"
DATASET_DIR = ASSETS_DIR / "handwriting"

FONTS = {
    # Variable fonts: many weights/widths, good augmentation variety.
    "NotoSansEthiopic.ttf": "https://github.com/google/fonts/raw/main/ofl/"
    "notosansethiopic/NotoSansEthiopic%5Bwdth,wght%5D.ttf",
    "NotoSerifEthiopic.ttf": "https://github.com/google/fonts/raw/main/ofl/"
    "notoserifethiopic/NotoSerifEthiopic%5Bwdth,wght%5D.ttf",
    "AbyssinicaSIL-Regular.ttf": "https://github.com/google/fonts/raw/main/ofl/"
    "abyssinicasil/AbyssinicaSIL-Regular.ttf",
}

HF_REPO = "Yaredoffice/geez-characters"
HF_FILE = "OCR_dataset.zip"


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        print(f"  already present: {dest.name}")
        return
    print(f"  {url}\n    -> {dest}")
    with requests.get(url, stream=True, timeout=60) as r:
        r.raise_for_status()
        with open(dest, "wb") as f:
            for chunk in r.iter_content(chunk_size=1 << 20):
                f.write(chunk)


def fetch_fonts(extra_urls: list[str]) -> None:
    for name, url in FONTS.items():
        download(url, FONTS_DIR / name)
    for url in extra_urls:
        download(url, FONTS_DIR / Path(url.split("?")[0]).name)


def fetch_dataset() -> None:
    """Download and extract the handwritten-character zip via huggingface_hub."""
    from huggingface_hub import hf_hub_download

    zip_path = hf_hub_download(repo_id=HF_REPO, filename=HF_FILE, repo_type="dataset")
    print(f"  downloaded {zip_path}")
    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        z.extractall(DATASET_DIR)
    print(f"  extracted to {DATASET_DIR}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fonts", action="store_true", help="download fonts")
    parser.add_argument("--dataset", action="store_true", help="download handwriting dataset")
    parser.add_argument(
        "--font-url",
        action="append",
        default=[],
        help="extra font URL to download (repeatable)",
    )
    args = parser.parse_args()

    if not args.fonts and not args.dataset:
        args.fonts = args.dataset = True

    if args.fonts:
        print("Fonts:")
        fetch_fonts(args.font_url)
    if args.dataset:
        print("Handwriting dataset:")
        fetch_dataset()


if __name__ == "__main__":
    main()
