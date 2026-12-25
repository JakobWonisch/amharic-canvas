/* Eval page — shows the target glyph, auto-predicts while drawing,
   includes the Fidel chart and example words. */

"use strict";

let autoTimer = null;

async function predictOnly() {
  if (!App.session) return;
  await predict();
}

/* ---------- practice ---------- */

function newTarget() {
  const pool = currentSet();
  let next = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1)
    while (next === App.target) next = pool[Math.floor(Math.random() * pool.length)];
  setTarget(next);
}

function setTarget(l) {
  App.target = l;
  $("target-glyph").textContent = l.char;
  $("target-name").textContent = l.name;
  clearCanvas();
  clearResults();
  $("draw").scrollIntoView({ behavior: "smooth", block: "nearest" });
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

initCanvas(() => {
  if (App.session) {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(predictOnly, 600);
  }
});
wireControls(newTarget);
App.onCorrect = newTarget;

clearCanvas();
buildSetSelect();
buildChart();
buildWords();
newTarget();
initModel();
