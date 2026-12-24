# Minecraft: Java Edition

A world's `level.dat` (world settings + the singleplayer player) or `playerdata/<UUID>.dat` (a player on a server/LAN).
**Close the world** before replacing the file — the game rewrites `level.dat` on exit.

## Format

[NBT](https://minecraft.wiki/w/NBT_format) (big-endian), usually gzip-compressed. The module changes only the values of existing
tags; NBT serialization is byte-exact (strings are kept as raw bytes). The edited file is written as gzip without compression
("stored" blocks) — Minecraft reads it like any other; the file gets larger. An unchanged save returns the original bytes.

Only tags present in the file are shown (the set differs between versions).

## Status

**experimental** — tests on a synthetic `level.dat` (built and compressed with Python). Needs checking on 1.20/1.21 worlds.
