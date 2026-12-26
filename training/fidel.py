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
    (0x1260, "b"),
    (0x1268, "v"),
    (0x1270, "t"),
    (0x1278, "č"),
    (0x1280, "ḫ"),
    (0x1290, "n"),
    (0x1298, "ñ"),
    (0x12A0, "ʾ"),
    (0x12A8, "k"),
    (0x12B8, "x"),
    (0x12C8, "w"),
    (0x12D0, "ʿ"),
    (0x12D8, "z"),
    (0x12E0, "ž"),
    (0x12E8, "y"),
    (0x12F0, "d"),
    (0x1300, "ǧ"),
    (0x1308, "g"),
    (0x1320, "ṭ"),
    (0x1328, "č̣"),
    (0x1330, "p̣"),
    (0x1338, "ṣ"),
    (0x1340, "ṣ́"),
    (0x1348, "f"),
    (0x1350, "p"),
]

# Labiovelar series: five forms each at columns 0, 2, 3, 4, 5 of their row.
# (codepoints, transliterated consonant)
LABIOVELARS: list[tuple[list[int], str]] = [
    ([0x1248, 0x124A, 0x124B, 0x124C, 0x124D], "qʷ"),
    ([0x1288, 0x128A, 0x128B, 0x128C, 0x128D], "ḫʷ"),
    ([0x12B0, 0x12B2, 0x12B3, 0x12B4, 0x12B5], "kʷ"),
    ([0x12C0, 0x12C2, 0x12C3, 0x12C4, 0x12C5], "xʷ"),
    ([0x1310, 0x1312, 0x1313, 0x1314, 0x1315], "gʷ"),
]
LABIOVELAR_VOWELS = ["e", "i", "a", "ē", ""]


# Optional set of codepoints kept for index stability but excluded from practice.
RARE: set[int] = set()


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
