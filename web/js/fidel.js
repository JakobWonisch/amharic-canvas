/* Amharic Fidel table — mirrors training/fidel.py (same label order!). */

const FIDEL_VOWELS = ["e", "u", "i", "a", "ē", "", "o"];
const FIDEL_FAMILIES = [
  [0x1200, "h"], [0x1208, "l"], [0x1210, "ḥ"], [0x1218, "m"],
  [0x1220, "ś"], [0x1228, "r"], [0x1230, "s"], [0x1238, "š"],
  [0x1240, "q"], [0x1250, "b"], [0x1258, "v"], [0x1260, "t"],
  [0x1268, "č"], [0x1270, "ḫ"], [0x1280, "n"], [0x1288, "ñ"],
  [0x1290, "ʾ"], [0x1298, "k"], [0x12A8, "x"], [0x12B8, "w"],
  [0x12C0, "ʿ"], [0x12C8, "z"], [0x12D0, "ž"], [0x12D8, "y"],
  [0x12E0, "d"], [0x12F0, "ǧ"], [0x12F8, "g"], [0x1308, "ṭ"],
  [0x1310, "č̣"], [0x1318, "p̣"], [0x1320, "ṣ"], [0x1328, "ṣ́"],
  [0x1330, "f"], [0x1338, "p"],
];
const FIDEL_LV_VOWELS = ["e", "i", "a", "ē", ""];
const FIDEL_LABIOVELARS = [
  [[0x1248, 0x124a, 0x124b, 0x124c, 0x124d], "qʷ"],
  [[0x1278, 0x127a, 0x127b, 0x127c, 0x127d], "ḫʷ"],
  [[0x12a0, 0x12a2, 0x12a3, 0x12a4, 0x12a5], "kʷ"],
  [[0x12b0, 0x12b2, 0x12b3, 0x12b4, 0x12b5], "xʷ"],
  [[0x1300, 0x1302, 0x1303, 0x1304, 0x1305], "gʷ"],
];

/* Real codepoints but unused in Amharic and missing from common fonts —
   kept for index stability, excluded from practice. */
const FIDEL_RARE = new Set(
  [0x1259, 0x125e, 0x1289, 0x128e, 0x12c1, 0x12c6, 0x1311, 0x1316]
);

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
