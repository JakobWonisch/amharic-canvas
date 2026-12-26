"""Shared model + data plumbing for train / evaluate / export_onnx."""

from __future__ import annotations

from pathlib import Path

import torch
import torch.nn as nn
from torchvision import datasets, transforms

from fidel import LABELS

IMAGE_SIZE = 64


def conv_bn_relu(cin: int, cout: int) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(cin, cout, 3, padding=1, bias=False),
        nn.BatchNorm2d(cout),
        nn.ReLU(inplace=True),
    )


class FidelNet(nn.Module):
    """Small CNN; adaptive pooling keeps it valid for any input size."""

    def __init__(self, num_classes: int):
        super().__init__()
        self.features = nn.Sequential(
            conv_bn_relu(1, 32),
            conv_bn_relu(32, 32),
            nn.MaxPool2d(2),  # 64 -> 32
            conv_bn_relu(32, 64),
            conv_bn_relu(64, 64),
            nn.MaxPool2d(2),  # -> 16
            conv_bn_relu(64, 128),
            conv_bn_relu(128, 128),
            nn.MaxPool2d(2),  # -> 8
            conv_bn_relu(128, 256),
            nn.AdaptiveAvgPool2d(1),
        )
        self.head = nn.Sequential(
            nn.Flatten(),
            nn.Dropout(0.25),
            nn.Linear(256, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.head(self.features(x))


def build_transforms(size: int = IMAGE_SIZE, train: bool = False) -> transforms.Compose:
    """Grayscale -> tensor -> invert (ink ~ 1.0 on black background)."""
    steps: list = [transforms.Grayscale(1)]
    if train:
        steps.append(
            transforms.RandomAffine(
                degrees=8, translate=(0.06, 0.06), scale=(0.92, 1.08), fill=255
            )
        )
    steps += [
        transforms.Resize((size, size)),
        transforms.ToTensor(),
        transforms.Lambda(lambda x: 1.0 - x),
    ]
    return transforms.Compose(steps)


def image_folder(root: Path, train: bool, size: int) -> datasets.ImageFolder:
    """ImageFolder over zero-padded class dirs ('0000'..'NNNN').

    Lexicographic dir order equals label-index order, so ImageFolder's
    class_to_idx lines up with fidel.LABELS.
    """
    ds = datasets.ImageFolder(
        str(root), transform=build_transforms(size, train), allow_empty=True
    )
    if len(ds.classes) == 0:
        raise SystemExit(f"no class folders under {root} — run generate_dataset.py first")
    return ds


def save_checkpoint(
    path: Path, model: nn.Module, num_classes: int, size: int, epoch: int, acc: float
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": model.state_dict(),
            "num_classes": num_classes,
            "labels": [l.char for l in LABELS],
            "image_size": size,
            "epoch": epoch,
            "val_acc": acc,
        },
        path,
    )


def load_checkpoint(path: Path, device: torch.device) -> tuple[FidelNet, dict]:
    ckpt = torch.load(path, map_location=device, weights_only=True)
    expected_labels = [l.char for l in LABELS]
    if ckpt.get("labels") != expected_labels:
        raise SystemExit(
            f"checkpoint {path} labels do not match training/fidel.py — retrain before evaluating or exporting"
        )
    model = FidelNet(ckpt["num_classes"]).to(device)
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    return model, ckpt
