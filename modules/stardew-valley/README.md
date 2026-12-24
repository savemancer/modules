# Stardew Valley

PC version 1.5/1.6, uncompressed saves. Edits the main farm file `<Name>_<number>` (no extension), not `SaveGameInfo`.

## Format

XML from .NET XmlSerializer: `<SaveGame>` → `<player>` → farmer fields. The module edits only the text of direct children
of `<player>` (same-named tags in nested elements — items, animals — are not touched) and
`<experiencePoints><int>` (order: farming, fishing, foraging, mining, combat, luck).
The rest of the document is kept byte for byte, and an unchanged save returns the original bytes.

Field paths were checked against [Stardew Checkup](https://github.com/MouseyPounds/stardew-checkup) (MIT, no code was copied).
XP thresholds for levels 1–10: 100, 380, 770, 1300, 2150, 3300, 4800, 6900, 10000, 15000.

## Limitations

- Compressed (zlib) saves are not supported.
- When "jumping" past skill levels 5 and 10, the game will not offer a profession choice.
- In multiplayer with a shared wallet the farm's money may not be stored on the player — test on a single-player save.

## Status

**experimental**: tests on a synthetic save. Needs checking on real saves.
