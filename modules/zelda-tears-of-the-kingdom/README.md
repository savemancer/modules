# The Legend of Zelda: Tears of the Kingdom

Edits `progress.sav` from Tears of the Kingdom (game versions 1.0–1.4).

| Tab | What |
|---|---|
| General | Rupees, heart containers, stamina wheels, Zonai battery, Pony Points, weapon/bow/shield slots |
| Items | Counts of arrows, materials and Zonai devices already in the pouch; Korok seeds, Zonaite, crystallized charges, Poes, Lights of Blessing and other countable key items |

The module only changes counts of items you already have. It does not add new items, weapons, armor or horses.

## Where the save is

The Switch keeps saves in its own memory, so you need either an emulator or a console with homebrew:
- yuzu and its forks: right-click the game → *Open Save Data Location*, then `slot_00` … `slot_05`;
- Ryujinx: right-click the game → *Open User Save Directory*, then `slot_00` … `slot_05`;
- console: export the save with JKSV, edit `progress.sav` from the slot folder, copy it back and restore it in JKSV.

Each slot folder also has `caption.sav` (the screenshot and date). Leave it as is.

## Format

The file starts with `0x01020304`. From `0x28` comes a table of `(u32 hash, u32 value)` pairs, where the hash is MurmurHash3 x86 32 (seed 0) of the variable name, for example `PlayerStatus.MaxLife` → `0xfbe01da1`. Numbers sit in the table itself; arrays and strings store an offset to `[u32 count][elements]`. The table ends at hash `0xa3db7114`. There is no checksum.

| Variable | Type | Notes |
|---|---|---|
| `PlayerStatus.CurrentRupee` | u32 | |
| `PlayerStatus.MaxLife` | u32 | 4 per heart |
| `PlayerStatus.MaxStamina` | f32 | 1000 per wheel |
| `PlayerStatus.MaxEnergy` | f32 | 1000 per battery cell |
| `HorseInnMemberPoint` | u32 | Pony Points |
| `Pouch.{Weapon,Bow,Shield}.ValidNum` | u32 array | element 0 is the number of slots |
| `Pouch.{Arrow,Material,SpecialParts,KeyItem}.Content.Name` | String64 array | item ids; filled slots come first |
| `Pouch.….Content.StockNum` | s32 array | counts, same order |

The module writes only the values you changed, in place: the file size and every other byte stay the same.

## Credits

The format, the variable names, the item names (English and Russian) and the sample save in `fixtures/` come from [Marc Robledo's savegame editor](https://github.com/marcrobledo/savegame-editors/tree/master/zelda-totk) (MIT). Item names were compiled there by Echocolat, Exincracci, HylianLZ and Karlos007.
