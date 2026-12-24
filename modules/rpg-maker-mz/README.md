# RPG Maker MZ games

One module for every game on the RPG Maker MZ engine that doesn't add its own save encryption.
Files `save/file<N>.rmmzsave` (not `global.rmmzsave` and not `config.rmmzsave`).

## Format

`JsonEx.stringify(contents)` → `pako.deflate(json, { to: "string", level: 1 })` → the string is written to the file as UTF-8
(each byte of the zlib stream becomes a U+0000…U+00FF character). Described in the
[MZ StorageManager reference](https://github.com/tonbijp/RPGMakerMZ/blob/master/Reference/StorageManager.md).
The module also reads raw zlib bytes and uncompressed JSON (some plugins use them) and writes the file back in the same form.

Writing uses zlib "stored" blocks (no compression): pako.inflate reads such a stream, and the file gets larger.
An unchanged save returns the original bytes.

| Path | What |
|---|---|
| `party._gold`, `party._steps` | gold, steps |
| `party._items` / `_weapons` / `_armors` | `{ "ID": count }` |
| `actors._data[i]` | `_name`, `_level`, `_exp[classId]`, `_hp`, `_mp`, `_tp`, `_paramPlus[8]` |

The save has no item names (they live in the game's `data/Items.json`) — the editor shows IDs.

## Limitations

- RPG Maker **MV** (`.rpgsave`, LZString) is not supported yet.
- Games with save-encryption plugins won't open (the module reports an error).
- A hero's level without matching experience may be lowered by the game on the next EXP gain.

## Status

**experimental** — tests on a synthetic save compressed with Python's zlib (level 1, like pako).
