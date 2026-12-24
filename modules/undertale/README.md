# Undertale

`file0` is the main save. **Close the game** before replacing it. The module does not touch `file8`, `file9` or `undertale.ini`.

## Format

Text, one value per line (~549 lines). Lines used (numbered from 1): 1 — name, 2 — LV, 3 — max HP,
10 — EXP, 11 — gold, 12 — kills. All other lines and line endings are kept as is.
The layout follows the open-source editors [UndertaleSaveEditor](https://github.com/Cofeiini/UndertaleSaveEditor) and
[Flowey's Time Machine](https://github.com/crumblingstatue/FloweysTimeMachine) (no code was copied).

On an LV change the module sets max HP with the game's formula: 16 + 4 × LV (99 at LV 20).

## Status

**experimental** — synthetic file. Needs checking on a real `file0`.
