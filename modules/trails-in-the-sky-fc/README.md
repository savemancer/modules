# The Legend of Heroes: Trails in the Sky FC

Steam version (`ed6_win.exe`, appid 251150). Tested on saves of 212,160 bytes.

## Tested in game (0.2.0)

| Edit | Result |
|---|---|
| Mira 7976 → 50000 (chapter 1) | ✔ shows 50000 |
| Estelle level 24 → 30 (chapter 3) | ✔ L30, EXP 9000, NEXT 9610; the game recalculated max HP and stats itself |
| Estelle level 7 → 15 (prologue) | ✔ the save loads |
| Maple Cookie 1 → 6 (prologue) | ✔ the save loads |

The `early.sav` fixture is a manual prologue save that crashes on load in the current game version **even without edits**;
it is fine for parsing tests but not for in-game checks.

## Where the saves are

Saves are synced through Steam Cloud and live in `Steam/userdata/<Steam ID>/251150/remote/FC/`:
`Auto0.sav`…`Auto9.sav` are autosaves, `SVDAT###.SAV` are manual saves.

**Replace an existing save with the edited file.** The game gets its file list from Steam Cloud,
so it will not see a new file (for example, `SVDAT003.SAV` in an empty slot).

**Close the game before replacing the file.** If Steam offers to choose between the local and cloud
versions on the next launch, choose the local one.

## Format (little-endian, no checksum)

| Offset | Size | Field |
|-------:|-----:|-------|
| 0x00000 | 3 × f32 | hero position on the map |
| 0x0000C | u32 | play time counter |
| 0x23E38 | 8 × u32 | party: character id or 0xFF |
| 0x23E58 | 8 × 52 | characters (order: Estelle, Joshua, Scherazard, Olivier, Kloe, Agate, Tita, Zin) |
| 0x24C88 | 1024 × (u16 id, u16 count) | inventory, filled from the start without gaps |
| 0x25C88 | u32 | Mira |
| 0x25C8C | u16 | BP (Bracer Guild points) |
| 0x25C90 | 7 × u32 | Sepith: earth, water, fire, wind, time, space, mirage |

Character record (52 bytes): `u16` level, max HP, HP, max EP, EP, CP · `u32` EXP (+0x0C) ·
`u16` STR, DEF, ATS, ADF, DEX, AGL, MOV, SPD (+0x10…+0x1E) · `u16` max CP (+0x20) · the rest is unexplored.

The absence of a checksum was verified by brute force (byte/word sums, CRC32) over several saves.

## Game data

`src/data.ts` is generated from `ED6_DT02.dat` (`T_ITEM`, `T_ITEM2`, `T_EXP`, `T_STATUS`): item names
and numeric tables only.

- The EXP threshold for level N is `EXP_TABLE[N]` = 10·N² (checked against saves: Estelle L7 / 562 EXP, Agate L26 / 6941 EXP).
  The last threshold is level 55.
- **The game recalculates max HP/EP/CP and stats on load** from level and equipment — the file holds a cache.
  Verified: after changing the level 24 → 30 the module wrote max HP 1587 / STR 160 / DEF 134 / ATS 120,
  and the game showed 1630 / 162 / 132 / 124. That is why these fields are read-only in the editor.
- The game takes level, EXP and current HP/EP/CP from the file as is (NEXT in game = 10·(N+1)², which confirms the EXP table).
- On a level change the module sets EXP to the threshold and the stats/HP cache to an estimate from the growth table
  (base + previous equipment bonus). Fields the user edited by hand are left alone.

## What can be edited

- Mira, BP, Sepith;
- level, EXP and current HP/EP/CP of all 8 characters (the game recalculates stats itself);
- the count of any of 366 items (0 removes the item). The order of existing items is preserved.

The party lineup is not editable.

## Page theme

The `theme/` folder styles the game page on the site. None of the art comes from the game:
- `background.webp` is an illustration made for Savemancer with ChatGPT (gpt-image);
- `frame.svg` is a gold frame;
- `parchment.svg` is a parchment texture;
- `emblem.svg` is a compass rose.

`Forum-Regular.ttf` is by Denis Masharov and is licensed under the SIL Open Font License 1.1 (see `theme/OFL.txt`).
