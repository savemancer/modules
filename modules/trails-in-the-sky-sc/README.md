# The Legend of Heroes: Trails in the Sky SC

Steam version (`ed6_win2.exe`, appid 251290). Tested on saves of 177,184 bytes.
Status: **experimental**. The layout is checked against real saves, but edits have not been tried in game yet.

## Where the saves are

Saves are synced through Steam Cloud and live next to the FC ones, in
`Steam/userdata/<Steam ID>/251150/remote/SC/`: `Auto0.sav`…`Auto9.sav` are autosaves, `SVDAT###.SAV` are manual saves.

**Replace an existing save with the edited file** and **close the game first**. If Steam offers to choose between
the local and cloud versions on the next launch, choose the local one.

## Format (little-endian, no checksum)

| Offset | Size | Field |
|-------:|-----:|-------|
| 0x1F42C | 8 × u32 | party: character id or 0xFF |
| 0x1F44C | 16 × 60 | characters (Estelle, Joshua, Scherazard, Olivier, Kloe, Agate, Tita, Zin, Kevin, Anelace, Josette, Richard, Kanone, Kurt, Julia, Mueller) |
| 0x22ECC | 2048 × (u16 id, u16 count) | inventory, filled from the start without gaps |
| 0x2534C | u32 | Mira |
| 0x25354 | 7 × u32 | Sepith: earth, water, fire, wind, time, space, mirage |

Character record (60 bytes): `u16` level (+0x00) · `u32` max HP (+0x04), HP (+0x08) · `u16` max EP, EP, CP (+0x0C…+0x10) ·
`u32` EXP (+0x14) · `u16` STR, DEF, ATS, ADF, DEX, AGL, MOV, SPD (+0x18…+0x26) · `u16` max CP (+0x28) ·
`u16` character id (+0x38) · the rest is unexplored.

How the layout was confirmed on ten consecutive autosaves:
- EXP grows after battles (16000 → 16072);
- current HP and CP change while the maximums stay fixed;
- unequipped characters match the game growth table exactly.

## Game data

`src/data.ts` is generated from `ED6_DT22.dat` (`T_ITEM`, `T_EXP`, `T_STATUS`): item ids, stack limits,
EXP thresholds (10·N², up to level 100) and per-character growth tables (levels 35–109).
English item names come from [GameSaveEditor](https://github.com/charlieuki/GameSaveEditor). Every id in that
list was checked against `T_ITEM`: 660 of the game's 661 named items are present, and the one missing (id 91) is
kept as is.

That project also reads EXP for SC at +0x0C. That offset actually holds max EP and EP; EXP is at +0x14.

## What can be edited

- Mira and Sepith;
- level, EXP and current HP/EP/CP of all 16 characters (the game is expected to recalculate stats itself, as in FC);
- the count of any of 660 items (0 removes the item). The order of existing items is preserved.

Not editable yet: BP (its offset is not confirmed) and the party lineup.

## Page theme

The `theme/` folder styles the game page on the site. None of the art comes from the game:
- `background.webp` is an illustration made for Savemancer with ChatGPT (gpt-image);
- `frame.svg` (a recoloured copy of the FC frame) and `emblem.svg` were drawn for Savemancer.

`Forum-Regular.ttf` is by Denis Masharov and is licensed under the SIL Open Font License 1.1 (see `theme/OFL.txt`).
