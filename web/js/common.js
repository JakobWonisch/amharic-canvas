/* Shared between practice (index) and eval pages:
   model loading, drawing canvas, preprocessing, inference, scoring. */

"use strict";

const $ = (id) => document.getElementById(id);

const App = {
  session: null,
  inputName: "input",
  outputName: "logits",
  inputSize: 64,
  labels: FIDEL.labels, // fallback ordering matches training/fidel.py
  target: null,
  score: 0,
  total: 0,
  streak: 0,
  canvas: null,
  ctx: null,
  preview: null,
  pctx: null,
  onCorrect: null, // page hook, called ~900ms after a correct check
};

/* ---------- model ---------- */

function setStatus(text, ok) {
  const el = $("model-status");
  el.textContent = text;
  el.className = "badge " + (ok === undefined ? "" : ok ? "ok" : "warn");
}

/* Loading-screen helpers — only active on pages that have #loading
   (the practice page); everywhere else they are no-ops. */
function loadingStep(text, frac) {
  const t = $("loading-text");
  const b = $("loading-bar");
  if (!t || !b) return;
  t.textContent = text;
  b.classList.toggle("pulse", frac === undefined);
  b.style.width = frac === undefined ? "35%" : (frac * 100).toFixed(0) + "%";
}

function endLoading() {
  const l = $("loading");
  const p = $("practice");
  if (l) l.hidden = true;
  if (p) p.hidden = false;
}

/* fetch with byte-level progress; falls back to a plain buffered
   download when the response body can't be streamed. */
async function fetchWithProgress(url, onProgress) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(url + " missing");
  const total = +resp.headers.get("content-length") || 0;
  if (!resp.body) return new Uint8Array(await resp.arrayBuffer());
  const reader = resp.body.getReader();
  const chunks = [];
  let done = 0;
  for (; ;) {
    const r = await reader.read();
    if (r.done) break;
    chunks.push(r.value);
    done += r.value.length;
    onProgress(done, total);
  }
  const buf = new Uint8Array(done);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.length;
  }
  return buf;
}

async function initModel() {
  const info = $("model-info"); // settings-card footer on the practice page
  setStatus("model loading");
  try {
    loadingStep("loading labels…");
    const r = await fetch("model/labels.json");
    if (!r.ok) throw new Error("labels.json missing");
    const meta = await r.json();
    App.labels = meta.labels.map((l, i) => ({ index: i, ...l }));
    App.inputSize = meta.image_size || 64;

    const model = await fetchWithProgress("model/amharic.onnx", (done, total) => {
      const mb = (n) => (n / 1e6).toFixed(1);
      loadingStep(
        total ? `downloading model… ${mb(done)}/${mb(total)} MB`
          : `downloading model… ${mb(done)} MB`,
        total ? done / total : undefined
      );
    });

    loadingStep("starting model…");
    App.session = await ort.InferenceSession.create(model, {
      executionProviders: ["wasm"],
    });
    App.inputName = App.session.inputNames[0];
    App.outputName = App.session.outputNames[0];
    setStatus("model ready");
    if (info)
      info.textContent =
        `model ready · ${App.labels.length} chars · ${App.inputSize}px · ` +
        "in-browser inference (wasm)";
    $("check-btn").disabled = false;
  } catch (e) {
    setStatus("no model", false);
    if (info)
      info.textContent =
        "no model — draw freely; run the training pipeline to enable checks";
  } finally {
    endLoading();
  }
}

/* ---------- canvas ---------- */

function clearCanvas() {
  App.ctx.fillStyle = "#fff";
  App.ctx.fillRect(0, 0, App.canvas.width, App.canvas.height);
}

function clearResults() {
  $("preds").innerHTML = "";
  App.pctx?.clearRect(0, 0, App.preview.width, App.preview.height);
}

function initCanvas(onStrokeEnd) {
  App.canvas = $("draw");
  App.ctx = App.canvas.getContext("2d", { willReadFrequently: true });
  App.preview = $("input-preview"); // absent on the practice page
  App.pctx = App.preview ? App.preview.getContext("2d") : null;
  const canvas = App.canvas;
  const ctx = App.ctx;

  ctx.lineWidth = canvas.width * 0.05;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#111";

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    const s = canvas.width / r.width;
    return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s };
  };

  let drawing = false;
  canvas.addEventListener("pointerdown", (e) => {
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y); // draw a dot on tap
    ctx.stroke();
    e.preventDefault();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    e.preventDefault();
  });

  canvas.addEventListener("pointerup", () => {
    drawing = false;
    if (onStrokeEnd) onStrokeEnd();
  });
}

/* ---------- preprocessing ---------- */

function preprocess() {
  const canvas = App.canvas;
  const ctx = App.ctx;
  const w = canvas.width;
  const h = canvas.height;
  const data = ctx.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4] < 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null; // empty canvas

  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const side = Math.ceil(Math.max(cw, ch) * 1.3) + 8;

  const sq = document.createElement("canvas");
  sq.width = sq.height = side;
  const sqx = sq.getContext("2d");
  sqx.fillStyle = "#fff";
  sqx.fillRect(0, 0, side, side);
  sqx.drawImage(canvas, minX, minY, cw, ch, (side - cw) / 2, (side - ch) / 2, cw, ch);

  const off = document.createElement("canvas");
  off.width = off.height = App.inputSize;
  const octx = off.getContext("2d");
  octx.fillStyle = "#fff";
  octx.fillRect(0, 0, App.inputSize, App.inputSize);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(sq, 0, 0, App.inputSize, App.inputSize);

  const d = octx.getImageData(0, 0, App.inputSize, App.inputSize).data;
  const t = new Float32Array(App.inputSize * App.inputSize);
  for (let i = 0; i < t.length; i++) t[i] = (255 - d[i * 4]) / 255; // ink -> ~1.0
  return { tensor: new ort.Tensor("float32", t, [1, 1, App.inputSize, App.inputSize]), canvas: off };
}

/* ---------- inference ---------- */

function softmax(logits) {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  let sum = 0;
  const exps = new Float32Array(logits.length);
  for (let i = 0; i < logits.length; i++) sum += exps[i] = Math.exp(logits[i] - max);
  for (let i = 0; i < exps.length; i++) exps[i] /= sum;
  return exps;
}

function renderPreds(topIdx, probs) {
  const box = $("preds");
  box.innerHTML = "";
  const idx = [...topIdx];
  const ti = App.target
    ? App.labels.findIndex((l) => l.char === App.target.char)
    : -1;
  if (ti >= 0 && !idx.includes(ti)) idx.push(ti); // target always shown, even outside top-5
  for (const i of idx) {
    const l = App.labels[i];
    const pct = probs[i] * 100;
    const row = document.createElement("div");
    row.className = "pred" + (l.char === App.target?.char ? " hit" : "");
    row.innerHTML =
      `<span class="pchar">${l.char}</span>` +
      `<span class="pname">${phonetic(l)}</span>` +
      `<span class="pbar"><span style="width:${Math.max(pct, 0.4)}%"></span></span>` +
      `<span class="pprob">${pct < 0.1 ? "<0.1" : pct.toFixed(1)}%</span>`;
    box.appendChild(row);
  }
}

function renderPreview(off) {
  const pctx = App.pctx;
  if (!pctx) return;
  pctx.imageSmoothingEnabled = false;
  pctx.clearRect(0, 0, App.preview.width, App.preview.height);
  pctx.drawImage(off, 0, 0, App.preview.width, App.preview.height);
}

async function predict() {
  const pp = preprocess();
  if (!pp) {
    $("preds").innerHTML = "";
    return null;
  }
  const out = await App.session.run({ [App.inputName]: pp.tensor });
  const probs = softmax(out[App.outputName].data);
  const top = [...probs.keys()].sort((a, b) => probs[b] - probs[a]).slice(0, 5);
  renderPreds(top, probs);
  renderPreview(pp.canvas);
  return top;
}

async function check() {
  if (!App.session) return null;
  const top = await predict();
  if (!top) return null;
  App.total += 1;
  const correct = App.labels[top[0]].char === App.target?.char;
  const almost = !correct && App.labels[top[1]]?.char === App.target?.char;
  if (correct) {
    App.score += 1;
    App.streak += 1;
    flash(true);
    if (App.onCorrect) setTimeout(App.onCorrect, 900);
  } else {
    App.streak = 0;
    flash(false);
  }
  updateScore();
  return { correct, almost };
}

function updateScore() {
  $("score").textContent = App.score;
  $("total").textContent = App.total;
  $("streak").textContent = App.streak;
}

function flash(ok) {
  const canvas = App.canvas;
  canvas.classList.remove("good", "bad");
  void canvas.offsetWidth; // restart animation
  canvas.classList.add(ok ? "good" : "bad");
}

/* ---------- practice sets ---------- */

function currentSet() {
  const v = $("set-select").value;
  if (v === "all") return FIDEL.labels.filter((l) => !l.rare);
  if (v === "core") return FIDEL.labels.filter((l) => !l.extended && !l.rare);
  if (v === "ext") return FIDEL.labels.filter((l) => l.extended);
  return FIDEL.labels.filter((l) => l.family === v.slice(4) && !l.rare);
}

function buildSetSelect() {
  const sel = $("set-select");
  sel.innerHTML =
    `<option value="all">All characters</option>` +
    `<option value="core">Core fidel</option>` +
    `<option value="ext">Labiovelars</option>`;
  const group = document.createElement("optgroup");
  group.label = "By family";
  const seen = new Set();
  for (const l of FIDEL.labels) {
    if (seen.has(l.family)) continue;
    seen.add(l.family);
    const o = document.createElement("option");
    o.value = "fam:" + l.family;
    o.textContent = `${l.family} — ${l.char}…`;
    group.appendChild(o);
  }
  sel.appendChild(group);
}

/* ---------- shared wiring ---------- */

function wireControls(newFn) {
  $("clear-btn").addEventListener("click", () => {
    clearCanvas();
    clearResults();
  });
  $("check-btn").addEventListener("click", check);
  $("new-btn").addEventListener("click", newFn);
  $("skip-btn").addEventListener("click", () => {
    App.streak = 0;
    $("streak").textContent = 0;
    newFn();
  });
  $("set-select").addEventListener("change", newFn);
}
