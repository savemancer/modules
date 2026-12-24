# Celeste

Slots `0.celeste`, `1.celeste`, `2.celeste` (not `settings.celeste`). **Close the game** before replacing a file.

## Format

XML (.NET XmlSerializer), root `<SaveData>`. The module changes only the text of direct children of the root
(`UnlockedAreas`, `CheatMode`, `AssistMode`, `VariantMode`, `TotalDeaths`, `TotalJumps`, `TotalWallJumps`, `TotalDashes`);
same-named tags inside `<Areas>` are not touched. Only fields present in the file are shown.

## Status

**experimental** — synthetic file. Needs checking on real saves.
