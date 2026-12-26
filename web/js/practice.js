/* Practice page — prompts with German phonetic spelling; the fidel itself
   stays hidden behind the Peek popup. Predictions only on Check, which then
   turns into Next to advance. The Settings overlay picks which letter
   families (all 7 forms at once) are practiced; persisted in localStorage. */

"use strict";

/* German phonetic spelling per consonant family (regular letters, no IPA):
   palatals get German digraphs (š->sch, č->tsch, ...); consonants German
   can't distinguish keep their transliteration mark (ḥ, ś, ṭ, ...) so no
   two families collapse to the same spelling. */
const DE_CONS = {
  h: "h", l: "l", "ḥ": "ḥ", m: "m", "ś": "ś", r: "r", s: "s", "š": "sch",
  q: "q", b: "b", v: "v", t: "t", "č": "tsch", "ḫ": "ḫ", n: "n", "ñ": "nj",
  "ʾ": "ʾ", k: "k", x: "ch", w: "w", "ʿ": "ʿ", z: "z", "ž": "ž", y: "j",
  d: "d", "ǧ": "dsch", g: "g", "ṭ": "ṭ", "č̣": "č̣", "p̣": "p̣",
  "ṣ": "ṣ", "ṣ́": "ṣ́", f: "f", p: "p",
  "qʷ": "qw", "ḫʷ": "ḫw", "kʷ": "kw", "xʷ": "chw", "gʷ": "gw",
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
  if ((l.family === "ʾ" || l.family === "ʿ") && l.order === 1)
    return DE_CONS[l.family] + "a";
  return (DE_CONS[l.family] ?? l.family) + DE_VOW[l.order - 1];
}

/* ---------- letter selection ---------- */

const STORE_KEY = "fidel.known-families";
const SORT_KEY = "fidel.family-sort";

/* Standard haleḥame order: each labiovelar series sits in its own row
   right after its parent consonant family (ቈ after ቀ, ኰ after ከ, ...).
   The labiovelar row always starts 8 codepoints after its parent row. */
const LV_PARENT = new Map(FIDEL_LABIOVELARS.map(([cps, c]) => [cps[0] - 8, c]));
const FAMILIES = FIDEL_FAMILIES.flatMap(([base, c]) =>
  LV_PARENT.has(base) ? [c, LV_PARENT.get(base)] : [c]);

/* German spelling label per family — what the settings list shows
   and what the German sort orders by. */
const deLabel = (fam) => DE_CONS[fam] ?? fam;

let sortMode = localStorage.getItem(SORT_KEY) === "german" ? "german" : "fidel";

function sortedFamilies() {
  return sortMode === "fidel"
    ? FAMILIES
    : [...FAMILIES].sort((a, b) => deLabel(a).localeCompare(deLabel(b), "de"));
}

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

  const render = () => {
    box.innerHTML = "";
    for (const fam of sortedFamilies()) {
      const rep = FIDEL.labels.find((l) => l.family === fam && !l.rare)
        ?? FIDEL.labels.find((l) => l.family === fam);
      const row = document.createElement("label");
      row.className = "fam-row";
      row.innerHTML =
        `<span class="fam-char eth">${rep.char}</span>` +
        `<span class="fam-name">${deLabel(fam)}</span>` +
        `<span class="fam-phon">„${phonetic(rep)}…“</span>` +
        `<span class="switch"><input type="checkbox"${known.has(fam) ? " checked" : ""}>` +
        `<span class="slider"></span></span>`;
      row.querySelector("input").addEventListener("change", (e) => {
        e.target.checked ? known.add(fam) : known.delete(fam);
        syncPool();
      });
      box.appendChild(row);
    }
  };

  const setSort = (mode) => {
    sortMode = mode;
    localStorage.setItem(SORT_KEY, mode);
    $("sort-fidel").classList.toggle("active", mode === "fidel");
    $("sort-german").classList.toggle("active", mode === "german");
    render();
  };
  $("sort-fidel").addEventListener("click", () => setSort("fidel"));
  $("sort-german").addEventListener("click", () => setSort("german"));

  setSort(sortMode);
  refreshMaster();
}

/* ---------- practice ---------- */

let checked = false; // check-btn acts as "Next" after a successful check

function setCheckBtn(next) {
  checked = next;
  const b = $("check-btn");
  b.textContent = next ? "Next" : "Check";
  b.classList.toggle("next", next);
  $("clear-btn").textContent = next ? "Retry" : "Clear";
  document.querySelector(".canvas-card").classList.toggle("checked", next);
}

function showPeek(on) {
  $("peek-overlay").hidden = !on;
  if (on && App.target) {
    $("peek-glyph").textContent = App.target.char;
    $("peek-phon").textContent = "„" + phonetic(App.target) + "“";
    $("peek-form").textContent = App.target.extended
      ? "labiovelar" : ORDINALS[App.target.order - 1] + " form";
  }
}

function resetRound() {
  setCheckBtn(false);
  showPeek(false);
  clearCanvas();
  clearResults();
  $("result-card").hidden = true;
  $("feedback").hidden = true;
}

function newTarget() {
  const p = pool();
  if (!p.length) {
    App.target = null;
    $("target-phon").textContent = "—";
    $("target-hint").textContent = "no letters selected — pick some in ⚙ Settings";
    $("target-hint").hidden = false;
    $("peek-btn").disabled = true;
    resetRound();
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
  $("target-hint").hidden = true;
  $("peek-btn").disabled = false;
  resetRound();
}

/* ---------- boot ---------- */

initCanvas(null); // no auto-predict — Check only

$("clear-btn").addEventListener("click", resetRound);
$("check-btn").addEventListener("click", async () => {
  if (checked) {
    newTarget();
    return;
  }
  const res = await check();
  if (res) {
    $("result-card").hidden = false;
    setCheckBtn(true);
    const f = $("feedback");
    f.hidden = false;
    f.textContent = res.correct ? "Good job!" : res.almost ? "Almost!" : "Not quite...";
    f.className = res.correct ? "good" : res.almost ? "almost" : "bad";
  }
});
$("skip-btn").addEventListener("click", () => {
  App.streak = 0;
  updateScore();
  newTarget();
});
$("peek-btn").addEventListener("click", () => showPeek(true));
$("peek-close").addEventListener("click", () => showPeek(false));
$("peek-overlay").addEventListener("click", (e) => {
  if (e.target.id === "peek-overlay") showPeek(false);
});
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
