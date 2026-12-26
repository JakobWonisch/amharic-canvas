/* Amharic Fidel table — mirrors training/fidel.py (same label order!). */

const FIDEL_VOWELS = ["e", "u", "i", "a", "ē", "", "o"];
const FIDEL_FAMILIES = [
  [0x1200, "h"], [0x1208, "l"], [0x1210, "ḥ"], [0x1218, "m"],
  [0x1220, "ś"], [0x1228, "r"], [0x1230, "s"], [0x1238, "š"],
  [0x1240, "q"], [0x1260, "b"], [0x1268, "v"], [0x1270, "t"],
  [0x1278, "č"], [0x1280, "ḫ"], [0x1290, "n"], [0x1298, "ñ"],
  [0x12A0, "ʾ"], [0x12A8, "k"], [0x12B8, "x"], [0x12C8, "w"],
  [0x12D0, "ʿ"], [0x12D8, "z"], [0x12E0, "ž"], [0x12E8, "y"],
  [0x12F0, "d"], [0x1300, "ǧ"], [0x1308, "g"], [0x1320, "ṭ"],
  [0x1328, "č̣"], [0x1330, "p̣"], [0x1338, "ṣ"], [0x1340, "ṣ́"],
  [0x1348, "f"], [0x1350, "p"],
];
const FIDEL_LV_VOWELS = ["e", "i", "a", "ē", ""];
const FIDEL_LABIOVELARS = [
  [[0x1248, 0x124a, 0x124b, 0x124c, 0x124d], "qʷ"],
  [[0x1288, 0x128a, 0x128b, 0x128c, 0x128d], "ḫʷ"],
  [[0x12b0, 0x12b2, 0x12b3, 0x12b4, 0x12b5], "kʷ"],
  [[0x12c0, 0x12c2, 0x12c3, 0x12c4, 0x12c5], "xʷ"],
  [[0x1310, 0x1312, 0x1313, 0x1314, 0x1315], "gʷ"],
];

/* Optional set of codepoints kept for index stability but excluded from practice. */
const FIDEL_RARE = new Set();

const FIDEL = (() => {
  const labels = [];
  for (const [base, c] of FIDEL_FAMILIES)
    FIDEL_VOWELS.forEach((v, i) =>
      labels.push({
        index: labels.length,
        char: String.fromCodePoint(base + i),
        name: c + v,
        family: c,
        order: i + 1,
        extended: false,
        rare: FIDEL_RARE.has(base + i),
      })
    );
  for (const [cps, c] of FIDEL_LABIOVELARS)
    cps.forEach((cp, i) =>
      labels.push({
        index: labels.length,
        char: String.fromCodePoint(cp),
        name: c + FIDEL_LV_VOWELS[i],
        family: c,
        order: 0,
        extended: true,
        rare: FIDEL_RARE.has(cp),
      })
    );
  return { labels };
})();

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

function phonetic(l) {
  if (l.extended) return DE_CONS[l.family] + DE_LV_VOW[l.name.slice(l.family.length)];
  /* The አ and ዐ rows carry vowels themselves: their 1st order is "a". */
  if ((l.family === "ʾ" || l.family === "ʿ") && l.order === 1)
    return DE_CONS[l.family] + "a";
  return (DE_CONS[l.family] ?? l.family) + DE_VOW[l.order - 1];
}

const EXAMPLE_WORDS = [
  { word: "ሰላም", roman: "selam", gloss: "peace / hello" },
  { word: "አማርኛ", roman: "amarəñña", gloss: "Amharic" },
  { word: "ቤት", roman: "bet", gloss: "house" },
  { word: "ውሃ", roman: "wəḥa", gloss: "water" },
  { word: "ልጅ", roman: "ləǧ", gloss: "child" },
  { word: "ምግብ", roman: "məgəb", gloss: "food" },
  { word: "ጤና", roman: "ṭena", gloss: "health" },
  { word: "መልካም", roman: "melkam", gloss: "good" },
  { word: "ፍቅር", roman: "fəqər", gloss: "love" },
  { word: "እንደምን", roman: "əndəmən", gloss: "how" },
];
