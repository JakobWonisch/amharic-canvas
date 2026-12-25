"""Benchmark a checkpoint on the held-out (val) fonts.

    python evaluate.py --ckpt checkpoints/best.pt --data data/generated
"""

from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path

import torch
from torch.utils.data import DataLoader

from fidel import LABELS
from model import image_folder, load_checkpoint


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ckpt", default=str(Path(__file__).parent / "checkpoints" / "best.pt"))
    parser.add_argument("--data", default=str(Path(__file__).parent / "data" / "generated"))
    parser.add_argument("--top-errors", type=int, default=15)
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model, ckpt = load_checkpoint(Path(args.ckpt), device)
    size = ckpt.get("image_size", 64)
    print(f"checkpoint: epoch {ckpt.get('epoch')}, val acc {ckpt.get('val_acc')}")

    ds = image_folder(Path(args.data) / "val", train=False, size=size)
    dl = DataLoader(ds, batch_size=256)

    per_class: Counter = Counter()
    per_class_ok: Counter = Counter()
    per_family: Counter = Counter()
    per_family_ok: Counter = Counter()
    confusions: Counter = Counter()

    with torch.no_grad():
        for x, y in dl:
            pred = model(x.to(device)).argmax(1).cpu()
            for p, t in zip(pred.tolist(), y.tolist()):
                per_class[t] += 1
                fam = LABELS[t].family
                per_family[fam] += 1
                if p == t:
                    per_class_ok[t] += 1
                    per_family_ok[fam] += 1
                else:
                    confusions[(t, p)] += 1

    total = sum(per_class.values())
    ok = sum(per_class_ok.values())
    print(f"\nval accuracy: {ok}/{total} = {ok / total:.4f}")

    print("\nworst families:")
    fam_rows = sorted(
        per_family,
        key=lambda f: per_family_ok[f] / per_family[f],
    )[: args.top_errors]
    for f in fam_rows:
        print(f"  {f:>3}: {per_family_ok[f] / per_family[f]:.3f} ({per_family_ok[f]}/{per_family[f]})")

    print("\ntop confusions (truth -> predicted):")
    for (t, p), n in confusions.most_common(args.top_errors):
        print(f"  {LABELS[t].char} {LABELS[t].name} -> {LABELS[p].char} {LABELS[p].name}  x{n}")


if __name__ == "__main__":
    main()
