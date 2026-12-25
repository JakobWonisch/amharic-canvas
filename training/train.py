"""Train FidelNet on the generated dataset.

    python train.py --data data/generated --epochs 30

Saves checkpoints/best.pt (best val accuracy) and checkpoints/last.pt.
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

import torch
import torch.nn as nn
from torch.utils.data import DataLoader

from fidel import NUM_CLASSES
from model import FidelNet, IMAGE_SIZE, image_folder, save_checkpoint


def evaluate(model: nn.Module, loader: DataLoader, device: torch.device) -> float:
    correct = total = 0
    model.eval()
    with torch.no_grad():
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            correct += (model(x).argmax(1) == y).sum().item()
            total += y.numel()
    return correct / max(total, 1)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", default=str(Path(__file__).parent / "data" / "generated"))
    parser.add_argument("--out", default=str(Path(__file__).parent / "checkpoints"))
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch", type=int, default=128)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--size", type=int, default=IMAGE_SIZE)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    torch.manual_seed(args.seed)
    device = torch.device(
        "cuda" if torch.cuda.is_available() else "cpu"
    )
    print(f"device: {device}")

    train_ds = image_folder(Path(args.data) / "train", train=True, size=args.size)
    val_ds = image_folder(Path(args.data) / "val", train=False, size=args.size)
    print(f"train: {len(train_ds)} imgs / {len(train_ds.classes)} classes")
    print(f"val:   {len(val_ds)} imgs / {len(val_ds.classes)} classes")

    train_dl = DataLoader(
        train_ds, batch_size=args.batch, shuffle=True,
        num_workers=args.workers, persistent_workers=args.workers > 0,
    )
    val_dl = DataLoader(val_ds, batch_size=256, num_workers=args.workers)

    model = FidelNet(NUM_CLASSES).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=args.epochs)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)

    best_acc = 0.0
    for epoch in range(1, args.epochs + 1):
        model.train()
        t0, loss_sum, seen = time.time(), 0.0, 0
        for x, y in train_dl:
            x, y = x.to(device), y.to(device)
            loss = loss_fn(model(x), y)
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            loss_sum += loss.item() * y.numel()
            seen += y.numel()
        sched.step()

        acc = evaluate(model, val_dl, device)
        tag = ""
        if acc > best_acc:
            best_acc = acc
            save_checkpoint(
                Path(args.out) / "best.pt", model, NUM_CLASSES, args.size, epoch, acc
            )
            tag = "  <- best"
        save_checkpoint(
            Path(args.out) / "last.pt", model, NUM_CLASSES, args.size, epoch, acc
        )
        print(
            f"epoch {epoch:3d}/{args.epochs}  loss {loss_sum / seen:.4f}  "
            f"val {acc:.4f}  ({time.time() - t0:.0f}s){tag}"
        )

    print(f"best val acc: {best_acc:.4f} -> {args.out}/best.pt")


if __name__ == "__main__":
    main()
