# Slay the Spire

PC version. Edits the current-run save `<CHARACTER>.autosave`.

**Go to the main menu (Save & Quit), close the game**, replace the file and continue the run.

## Format

`base64(JSON XOR "key")` — the key `key` repeats byte by byte. Old versions and mods may store plain JSON —
the module supports both and writes the file back in the form it received.
Only field values are edited; the rest of the JSON is kept byte for byte, and an unchanged save returns the original bytes.

The format is described after [libsts](https://docs.rs/crate/libsts/latest) and [spireslayer](https://github.com/rahmatnazali/spireslayer) (no code was copied).

## Status

**experimental**: tests on a synthetic run encoded by an independent encoder. Needs checking on real saves.
Only fields present in the file are shown.
