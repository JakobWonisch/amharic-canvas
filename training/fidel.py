"""Amharic Fidel (Ethiopic syllabary) label table.

Single source of truth for the character set used by the training pipeline
and the exported ``labels.json`` consumed by the web app.

The Ethiopic Unicode block (U+1200..) lays out each consonant family in a row
of eight cells; the first seven cells are the vowel orders used in Amharic.
Some rows instead hold labiovelar (rounded-consonant) series, which we model
as "extended" characters.

Transliteration follows the common scholarly convention
(h l ḥ m ś r s š q b v t č ḫ n ñ ʾ k x w ʿ z ž y d ǧ g ṭ č̣ p̣ ṣ ṣ́ f p)
with vowel orders e u i a ē - o.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

# Vowel suffix per order (1st..7th). Order 6 is the "bare" consonant.
VOWELS = ["e", "u", "i", "a", "ē", "", "o"]

# (base codepoint, transliterated consonant) for each 7-order family.
FAMILIES: list[tuple[int, str]] = [
    (0x1200, "h"),
    (0x1208, "l"),
    (0x1210, "ḥ"),
    (0x1218, "m"),
    (0x1220, "ś"),
    (0x1228, "r"),
    (0x1230, "s"),
    (0x1238, "š"),
    (0x1240, "q"),
    (0x1250, "b"),
    (0x1258, "v"),
    (0x1260, "t"),
    (0x1268, "č"),
    (0x1270, "ḫ"),
    (0x1280, "n"),
    (0x1288, "ñ"),
    (0x1290, "ʾ"),
    (0x1298, "k"),
    (0x12A8, "x"),
    (0x12B8, "w"),
    (0x12C0, "ʿ"),
    (0x12C8, "z"),
    (0x12D0, "ž"),
    (0x12D8, "y"),
    (0x12E0, "d"),
    (0x12F0, "ǧ"),
    (0x12F8, "g"),
    (0x1308, "ṭ"),
    (0x1310, "č̣"),
    (0x1318, "p̣"),
    (0x1320, "ṣ"),
    (0x1328, "ṣ́"),
    (0x1330, "f"),
    (0x1338, "p"),
]

# Labiovelar series: five forms each at columns 0, 2, 3, 4, 5 of their row.
# (codepoints, transliterated consonant)
LABIOVELARS: list[tuple[list[int], str]] = [
    ([0x1248, 0x124A, 0x124B, 0x124C, 0x124D], "qʷ"),
    ([0x1278, 0x127A, 0x127B, 0x127C, 0x127D], "ḫʷ"),
    ([0x12A0, 0x12A2, 0x12A3, 0x12A4, 0x12A5], "kʷ"),
    ([0x12B0, 0x12B2, 0x12B3, 0x12B4, 0x12B5], "xʷ"),
    ([0x1300, 0x1302, 0x1303, 0x1304, 0x1305], "gʷ"),
]
LABIOVELAR_VOWELS = ["e", "i", "a", "ē", ""]


# Forms that are real codepoints but unused in Amharic and missing from all
# common fonts — kept for index stability, excluded from practice.
RARE = {0x1259, 0x125E, 0x1289, 0x128E, 0x12C1, 0x12C6, 0x1311, 0x1316}


@dataclass(frozen=True)
class Label:
    index: int
    char: str
    name: str  # transliteration, e.g. "šo" for ሾ
    family: str  # transliterated consonant, e.g. "š"
    order: int  # 1..7 for core fidel, 0 for labiovelars
    extended: bool
    rare: bool


def build_labels() -> list[Label]:
    labels: list[Label] = []
    for base, consonant in FAMILIES:
        for order, vowel in enumerate(VOWELS, start=1):
            labels.append(
                Label(
                    index=len(labels),
                    char=chr(base + order - 1),
                    name=consonant + vowel,
                    family=consonant,
                    order=order,
                    extended=False,
                    rare=base + order - 1 in RARE,
                )
            )
    for codepoints, consonant in LABIOVELARS:
        for cp, vowel in zip(codepoints, LABIOVELAR_VOWELS):
            labels.append(
                Label(
                    index=len(labels),
                    char=chr(cp),
                    name=consonant + vowel,
                    family=consonant,
                    order=0,
                    extended=True,
                    rare=cp in RARE,
                )
            )
    return labels


LABELS: list[Label] = build_labels()
NUM_CLASSES = len(LABELS)
CHAR_TO_INDEX = {label.char: label.index for label in LABELS}


def labels_json() -> str:
    """JSON consumed by the web app: index-ordered character metadata."""
    return json.dumps(
        {
            "num_classes": NUM_CLASSES,
            "labels": [
                {
                    "char": l.char,
                    "name": l.name,
                    "family": l.family,
                    "order": l.order,
                    "extended": l.extended,
                    "rare": l.rare,
                }
                for l in LABELS
            ],
        },
        ensure_ascii=False,
        indent=2,
    )


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="emit labels as JSON")
    parser.add_argument("--list", action="store_true", help="print the label table")
    args = parser.parse_args()

    if args.json:
        print(labels_json())
    else:
        for l in LABELS:
            print(f"{l.index:3d}  {l.char}  U+{ord(l.char):04X}  {l.name}")
        print(f"total: {NUM_CLASSES} classes")
