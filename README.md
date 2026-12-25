# amharic-canvas

Practice app for handwritten Amharic (Fidel / Ethiopic) characters with
in-browser recognition, plus a turnkey pipeline to train the model yourself.

- **web/** — static site: practice app at `/` (phonetic prompt + form number,
  draw from memory, Peek reveals the fidel), model-eval variant at `/eval`
  (drawing canvas with live predictions, Fidel chart, example words, top-5
  predictions, live view of the model input).
  Inference runs client-side via ONNX Runtime Web — no backend.
- **training/** — Python pipeline: download fonts + handwriting data, generate
  an augmented dataset, train a small CNN, benchmark on held-out fonts, export
  ONNX into `web/model/`.

## Run the app

```sh
docker compose up -d --build       # http://localhost:8080 (PORT=xxxx to remap)
docker compose logs -f             # follow logs; `docker compose down` to stop
# or without docker:
cd web && python3 -m http.server 8080
```

The image serves `web/` via nginx, so whatever is in `web/model/` at build
time is baked in — run `make export` before building to ship recognition.
Without `web/model/amharic.onnx` the app runs in free-drawing mode (no
predictions). Train and export a model to enable recognition — see below.

## Train a model

```sh
make deps      # python venv + requirements
make assets    # download Ethiopic fonts (+ handwriting dataset)
make data      # render augmented 64x64 dataset -> training/data/generated
make train     # train CNN -> training/checkpoints/best.pt
make eval      # accuracy + confusions on held-out fonts
make export    # -> web/model/amharic.onnx + labels.json
```

### Nix / NixOS

The repo has a `flake.nix` — no local Python install needed:

```sh
nix develop            # CPU dev shell (torch, pillow, onnx, ...)
nix run .#web          # serve the app on :8080 (no docker)

# or run pipeline steps directly from the repo root:
nix run .#assets
nix run .#data -- --variants 24
nix run .#train -- --epochs 30
nix run .#eval
nix run .#export
```

#### GPU training (x86_64, NVIDIA)

```sh
nix run .#cuda         # FHS env; first run bootstraps .venv with upstream
                       # PyPI wheels (torch already bundles CUDA — nothing
                       # compiles), then drops into a bash shell
make data train eval export   # inside that shell
```

Requires an NVIDIA driver; `/run/opengl-driver/lib` is added to
`LD_LIBRARY_PATH` automatically (NixOS default location for `libcuda.so`).
The `.venv` is shared with the CPU path — delete it to switch variants.

PyPI's `torch` wheel tracks the newest CUDA, which needs a recent driver.
The bootstrap checks `nvidia-smi` and pins an older wheel automatically
when needed (driver CUDA 12.8/12.9 → `torch==2.11.0+cu128`). If
`torch.cuda.is_available()` is still False, reinstall a matching wheel:

```sh
uv pip install --python .venv/bin/python \
  "torch==2.11.0+cu128" "torchvision==0.26.0+cu128" \
  -r training/requirements.txt \
  --extra-index-url https://download.pytorch.org/whl/cu128 \
  --index-strategy unsafe-best-match
```


Fonts whose filename matches `--val-fonts` (default `NotoSerifEthiopic`) are
held out for validation. Drop extra `.ttf`/`.otf` files into
`training/assets/fonts/` for more variety.

### Real handwriting data

`make assets` also downloads the
[Yaredoffice/geez-characters](https://huggingface.co/datasets/Yaredoffice/geez-characters)
dataset (Apache-2.0, 13k 32×32 samples, 287 classes) into
`training/assets/handwriting/`. Its class folders are numbered `0..286` and the
publisher does not document the id→character mapping, so it is merged only if
you supply a CSV (`folder_id,char`) via
`generate_dataset.py --handwriting-dir assets/handwriting --class-map map.csv`.

### How it fits together

`training/fidel.py` defines the label set (263 classes: 34 consonant families
× 7 vowel orders + 25 labiovelars). The same table is mirrored in
`web/js/fidel.js` — keep them in sync if you change the character set.
Both the renderer and the app normalize to black-ink-on-white, crop to the
ink bounding box, pad to square, and resize to 64×64; tensors are inverted so
ink ≈ 1.0.

## Credits

- Fonts: Abyssinica SIL (SIL, OFL), Noto Sans/Serif Ethiopic (Google, OFL).
- Dataset: Yaredoffice/geez-characters (Apache-2.0).
