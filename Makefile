PY := $(shell [ -x .venv/bin/python ] && echo .venv/bin/python || echo python3)
TRAIN := training

.PHONY: app assets data train eval export deps

app:            ## serve web/ locally (no docker)
	cd web && $(PY) -m http.server 8080

docker:         ## build + run the app container on :8080
	docker build -t amharic-canvas .
	docker run --rm -p 8080:80 amharic-canvas

deps:           ## install training dependencies
	$(PY) -m venv .venv
	.venv/bin/pip install -r $(TRAIN)/requirements.txt

assets:         ## download fonts + handwriting dataset
	$(PY) $(TRAIN)/download_assets.py

data:           ## render augmented dataset from fonts
	$(PY) $(TRAIN)/generate_dataset.py

train:          ## train the model
	$(PY) $(TRAIN)/train.py

eval:           ## benchmark on held-out fonts
	$(PY) $(TRAIN)/evaluate.py

export:         ## export ONNX model into web/model/
	$(PY) $(TRAIN)/export_onnx.py
