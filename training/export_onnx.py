"""Export a checkpoint to ONNX for the web app.

    python export_onnx.py --ckpt checkpoints/best.pt

Writes web/model/amharic.onnx + web/model/labels.json and, when onnxruntime
is installed, verifies the export against PyTorch on a random input.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import json

import torch

from fidel import labels_json
from model import load_checkpoint

WEB_MODEL_DIR = Path(__file__).resolve().parent.parent / "web" / "model"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ckpt", default=str(Path(__file__).parent / "checkpoints" / "best.pt"))
    parser.add_argument("--out", default=str(WEB_MODEL_DIR))
    parser.add_argument("--opset", type=int, default=17)
    args = parser.parse_args()

    device = torch.device("cpu")
    model, ckpt = load_checkpoint(Path(args.ckpt), device)
    size = ckpt.get("image_size", 64)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    onnx_path = out / "amharic.onnx"
    dummy = torch.zeros(1, 1, size, size)
    export_kwargs = dict(
        opset_version=args.opset,
        input_names=["input"],
        output_names=["logits"],
        dynamic_axes={"input": {0: "batch"}, "logits": {0: "batch"}},
    )
    try:
        torch.onnx.export(model, dummy, onnx_path, external_data=False, **export_kwargs)
    except TypeError:  # torch<2.9 has no external_data kwarg
        torch.onnx.export(model, dummy, onnx_path, **export_kwargs)
    meta = json.loads(labels_json())
    meta["image_size"] = size
    (out / "labels.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {onnx_path} and labels.json ({size}x{size} input)")

    try:
        import numpy as np
        import onnxruntime as ort
    except ImportError:
        print("onnxruntime not installed; skipping parity check")
        return

    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    x = np.random.default_rng(0).random((2, 1, size, size), dtype=np.float32)
    onnx_out = sess.run(["logits"], {"input": x})[0]
    with torch.no_grad():
        torch_out = model(torch.from_numpy(x)).numpy()
    diff = np.abs(onnx_out - torch_out).max()
    print(f"parity check: max |onnx - torch| = {diff:.6f}")
    assert diff < 1e-4, "ONNX export diverges from PyTorch"


if __name__ == "__main__":
    main()
