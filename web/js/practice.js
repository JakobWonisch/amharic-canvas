/* Practice page — prompts with German phonetic spelling + form number;
   the fidel itself stays hidden behind Peek. Predictions only on Check,
   advancing requires the Next button. The Settings overlay picks which
   letter families (all 7 forms at once) are practiced; persisted in
   localStorage. */

"use strict";

/* German phonetic spelling per consonant family (regular letters, no IPA):
   ejectives collapse onto their plain counterparts (q->k, ṭ->t, ...) since
   German can't spell them; the form number and Peek resolve ambiguity. */
const DE_CONS = {
  h: "h", l: "l", "ḥ": "h", m: "m", "ś": "s", r: "r", s: "s", "š": "sch",
  q: "k", b: "b", v: "w", t: "t", "č": "tsch", "ḫ": "ch", n: "n", "ñ": "nj",
  "ʾ": "", k: "k", x: "ch", w: "w", "ʿ": "", z: "s", "ž": "sch", y: "j",
  d: "d", "ǧ": "dsch", g: "g", "ṭ": "t", "č̣": "tsch", "p̣": "p",
  "ṣ": "z", "ṣ́": "z", f: "f", p: "p",
  "qʷ": "kw", "ḫʷ": "chw", "kʷ": "kw", "xʷ": "chw", "gʷ": "gw",
};

/* Orders 1–7 -> German vowel spelling. Orders 1 and 6 are the same vowel
   (/ɨ/, "ä"); order 5 is the pure "e". */
const DE_VOW = ["ä", "u", "i", "a", "e", "ä", "o"];

/* Labiovelar vowel set is [e, i, a, ē, ""] — same phonetic mapping. */
const DE_LV_VOW = { e: "ä", i: "i", a: "a", "ē": "e", "": "ä" };

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];

function phonetic(l) {
  if (l.extended) return DE_CONS[l.family] + DE_LV_VOW[l.name.slice(l.family.length)];
  /* The አ and ዐ rows carry vowels themselves: their 1st order is "a". */
  if ((l.family === "ʾ" || l.family === "ʿ") && l.order === 1) return "a";
  return (DE_CONS[l.family] ?? l.family) + DE_VOW[l.order - 1];
}

/* ---------- letter selection ---------- */

const STORE_KEY = "fidel.known-families";
const FAMILIES = [
  ...FIDEL_FAMILIES.map(([, c]) => c),
  ...FIDEL_LABIOVELARS.map(([, c]) => c),
];

let known = loadKnown();

function loadKnown() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY));
    if (Array.isArray(v)) return new Set(v);
  } catch (e) { /* fall through to default */ }
  return new Set(FAMILIES);
}

function saveKnown() {
  localStorage.setItem(STORE_KEY, JSON.stringify([...known]));
}

function pool() {
  return FIDEL.labels.filter((l) => !l.rare && known.has(l.family));
}

function buildSettings() {
  const box = $("family-list");
  const master = $("family-all");
  const refreshMaster = () => {
    master.checked = known.size === FAMILIES.length;
    master.indeterminate = known.size > 0 && known.size < FAMILIES.length;
  };
  const syncPool = () => {
    saveKnown();
    refreshMaster();
    if (!pool().includes(App.target)) newTarget();
  };

  master.addEventListener("change", () => {
    known.clear();
    if (master.checked) FAMILIES.forEach((f) => known.add(f));
    box.querySelectorAll("input").forEach((i) => (i.checked = master.checked));
    syncPool();
  });

  for (const fam of FAMILIES) {
    const rep = FIDEL.labels.find((l) => l.family === fam && !l.rare)
      ?? FIDEL.labels.find((l) => l.family === fam);
    const row = document.createElement("label");
    row.className = "fam-row";
    row.innerHTML =
      `<span class="fam-char eth">${rep.char}</span>` +
      `<span class="fam-name">${fam}</span>` +
      `<span class="fam-phon">„${phonetic(rep)}…“</span>` +
      `<span class="switch"><input type="checkbox"${known.has(fam) ? " checked" : ""}>` +
      `<span class="slider"></span></span>`;
    row.querySelector("input").addEventListener("change", (e) => {
      e.target.checked ? known.add(fam) : known.delete(fam);
      syncPool();
    });
    box.appendChild(row);
  }
  refreshMaster();
}

/* ---------- practice ---------- */

function setPeek(on) {
  const g = $("target-glyph");
  g.textContent = on && App.target ? App.target.char : "?";
  g.classList.toggle("concealed", !on);
  $("peek-btn").textContent = on ? "Hide" : "Peek";
}

function peekOn() {
  return !$("target-glyph").classList.contains("concealed");
}

function newTarget() {
  const p = pool();
  if (!p.length) {
    App.target = null;
    $("target-phon").textContent = "—";
    $("target-form").textContent = "no letters selected";
    setPeek(false);
    clearCanvas();
    clearResults();
    $("model-sees").hidden = true;
    $("next-btn").disabled = true;
    return;
  }
  let next = p[Math.floor(Math.random() * p.length)];
  if (p.length > 1)
    while (next === App.target) next = p[Math.floor(Math.random() * p.length)];
  setTarget(next);
}

function setTarget(l) {
  App.target = l;
  $("target-phon").textContent = "„" + phonetic(l) + "“";
  $("target-form").textContent = l.extended ? "labiovelar" : ORDINALS[l.order - 1] + " form";
  setPeek(false);
  clearCanvas();
  clearResults();
  $("model-sees").hidden = true;
  $("next-btn").disabled = true;
}

/* ---------- boot ---------- */

initCanvas(null); // no auto-predict — Check only

$("clear-btn").addEventListener("click", () => {
  clearCanvas();
  clearResults();
});
$("check-btn").addEventListener("click", async () => {
  if (await check()) {
    $("model-sees").hidden = false;
    $("next-btn").disabled = false;
  }
});
$("next-btn").addEventListener("click", newTarget);
$("skip-btn").addEventListener("click", () => {
  App.streak = 0;
  updateScore();
  newTarget();
});
$("peek-btn").addEventListener("click", () => setPeek(!peekOn()));
$("settings-btn").addEventListener("click", () => {
  $("settings-overlay").hidden = false;
});
$("settings-close").addEventListener("click", () => {
  $("settings-overlay").hidden = true;
});
$("settings-overlay").addEventListener("click", (e) => {
  if (e.target.id === "settings-overlay") e.target.hidden = true;
});

clearCanvas();
buildSettings();
newTarget();
initModel();
