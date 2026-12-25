/* Fidel Practice — canvas + in-browser ONNX inference. */

"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("draw");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const preview = $("input-preview");
const pctx = preview.getContext("2d");

let session = null;
let inputName = "input";
let outputName = "logits";
let inputSize = 64;
let labels = FIDEL.labels; // fallback ordering matches training/fidel.py
let target = null;
let autoTimer = null;
let score = 0;
let total = 0;
let streak = 0;

/* ---------- model ---------- */

function setStatus(text, ok) {
  const el = $("model-status");
  el.textContent = text;
  el.className = "badge " + (ok === undefined ? "" : ok ? "ok" : "warn");
}

async function initModel() {
  setStatus("loading model…");
  try {
    const r = await fetch("model/labels.json");
    if (!r.ok) throw new Error("labels.json missing");
    const meta = await r.json();
    labels = meta.labels.map((l, i) => ({ index: i, ...l }));
    inputSize = meta.image_size || 64;

    session = await ort.InferenceSession.create("model/amharic.onnx", {
      executionProviders: ["wasm"],
    });
    inputName = session.inputNames[0];
    outputName = session.outputNames[0];
    setStatus(`model ready · ${labels.length} chars · ${inputSize}px`);
    $("check-btn").disabled = false;
  } catch (e) {
    setStatus("no model — draw freely; run the training pipeline to enable checks", false);
  }
}

/* ---------- canvas ---------- */

function clearCanvas() {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  const s = canvas.width / r.width;
  return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s };
}

let drawing = false;
ctx.lineWidth = canvas.width * 0.05;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.strokeStyle = "#111";

canvas.addEventListener("pointerdown", (e) => {
  drawing = true;
  canvas.setPointerCapture(e.pointerId);
  const p = pointerPos(e);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y); // draw a dot on tap
  ctx.stroke();
  e.preventDefault();
});

canvas.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  const p = pointerPos(e);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  e.preventDefault();
});

canvas.addEventListener("pointerup", () => {
  drawing = false;
  if (session) {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(predictOnly, 600);
  }
});

/* ---------- preprocessing ---------- */

function preprocess() {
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
  off.width = off.height = inputSize;
  const octx = off.getContext("2d");
  octx.fillStyle = "#fff";
  octx.fillRect(0, 0, inputSize, inputSize);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(sq, 0, 0, inputSize, inputSize);

  const d = octx.getImageData(0, 0, inputSize, inputSize).data;
  const t = new Float32Array(inputSize * inputSize);
  for (let i = 0; i < t.length; i++) t[i] = (255 - d[i * 4]) / 255; // ink -> ~1.0
  return { tensor: new ort.Tensor("float32", t, [1, 1, inputSize, inputSize]), canvas: off };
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
  for (const i of topIdx) {
    const l = labels[i];
    const row = document.createElement("div");
    row.className = "pred" + (l.char === target?.char ? " hit" : "");
    row.innerHTML =
      `<span class="pchar">${l.char}</span>` +
      `<span class="pname">${l.name}</span>` +
      `<span class="pbar"><span style="width:${(probs[i] * 100).toFixed(1)}%"></span></span>` +
      `<span class="pprob">${(probs[i] * 100).toFixed(1)}%</span>`;
    box.appendChild(row);
  }
}

function renderPreview(off) {
  pctx.imageSmoothingEnabled = false;
  pctx.clearRect(0, 0, preview.width, preview.height);
  pctx.drawImage(off, 0, 0, preview.width, preview.height);
}

async function predict() {
  const pp = preprocess();
  if (!pp) {
    $("preds").innerHTML = "";
    return null;
  }
  const out = await session.run({ [inputName]: pp.tensor });
  const probs = softmax(out[outputName].data);
  const top = [...probs.keys()].sort((a, b) => probs[b] - probs[a]).slice(0, 5);
  renderPreds(top, probs);
  renderPreview(pp.canvas);
  return top[0];
}

async function predictOnly() {
  if (!session) return;
  await predict();
}

async function check() {
  if (!session) return;
  const top = await predict();
  if (top === null) return;
  total += 1;
  const correct = labels[top].char === target?.char;
  if (correct) {
    score += 1;
    streak += 1;
    flash(true);
    setTimeout(newTarget, 900);
  } else {
    streak = 0;
    flash(false);
  }
  $("score").textContent = score;
  $("total").textContent = total;
  $("streak").textContent = streak;
}

function flash(ok) {
  canvas.classList.remove("good", "bad");
  void canvas.offsetWidth; // restart animation
  canvas.classList.add(ok ? "good" : "bad");
}

/* ---------- practice ---------- */

function currentSet() {
  const v = $("set-select").value;
  if (v === "all") return FIDEL.labels.filter((l) => !l.rare);
  if (v === "core") return FIDEL.labels.filter((l) => !l.extended && !l.rare);
  if (v === "ext") return FIDEL.labels.filter((l) => l.extended);
  return FIDEL.labels.filter((l) => l.family === v.slice(4) && !l.rare);
}

function newTarget() {
  const pool = currentSet();
  let next = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1)
    while (next === target) next = pool[Math.floor(Math.random() * pool.length)];
  setTarget(next);
}

function setTarget(l) {
  target = l;
  $("target-glyph").textContent = l.char;
  $("target-name").textContent = l.name;
  clearCanvas();
  $("preds").innerHTML = "";
  pctx.clearRect(0, 0, preview.width, preview.height);
  $("draw").scrollIntoView({ behavior: "smooth", block: "nearest" });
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

/* ---------- fidel chart + words ---------- */

function buildChart() {
  const table = document.createElement("table");
  table.className = "fidel";

  const head = document.createElement("tr");
  head.appendChild(document.createElement("th"));
  for (const v of ["e", "u", "i", "a", "ē", "·", "o"]) {
    const th = document.createElement("th");
    th.textContent = v;
    head.appendChild(th);
  }
  table.appendChild(head);

  for (const [base, c] of FIDEL_FAMILIES) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.textContent = c;
    tr.appendChild(th);
    for (let i = 0; i < 7; i++) {
      const label = FIDEL.labels.find((l) => l.char === String.fromCodePoint(base + i));
      const td = document.createElement("td");
      td.className = "cell" + (label.rare ? " rare" : "");
      td.textContent = label.char;
      td.title = label.name;
      if (!label.rare) td.addEventListener("click", () => setTarget(label));
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }

  for (const [cps, c] of FIDEL_LABIOVELARS) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.textContent = c;
    tr.appendChild(th);
    for (const cp of cps) {
      const label = FIDEL.labels.find((l) => l.char === String.fromCodePoint(cp));
      const td = document.createElement("td");
      td.className = "cell ext";
      td.textContent = label.char;
      td.title = label.name;
      td.addEventListener("click", () => setTarget(label));
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }

  $("chart").appendChild(table);
}

function buildWords() {
  const box = $("words");
  for (const w of EXAMPLE_WORDS) {
    const el = document.createElement("div");
    el.className = "word";
    el.innerHTML = `<span class="wword">${w.word}</span>` +
      `<span class="wroman">${w.roman}</span>` +
      `<span class="wgloss">${w.gloss}</span>`;
    box.appendChild(el);
  }
}

/* ---------- boot ---------- */

$("clear-btn").addEventListener("click", () => {
  clearCanvas();
  $("preds").innerHTML = "";
  pctx.clearRect(0, 0, preview.width, preview.height);
});
$("check-btn").addEventListener("click", check);
$("new-btn").addEventListener("click", newTarget);
$("skip-btn").addEventListener("click", () => {
  streak = 0;
  $("streak").textContent = 0;
  newTarget();
});
$("set-select").addEventListener("change", newTarget);

clearCanvas();
buildSetSelect();
buildChart();
buildWords();
newTarget();
initModel();
