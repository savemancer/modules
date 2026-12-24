# Example RPG

A tutorial module for a made-up format. Use it as a template when writing your own.

## `.xsav` format (little-endian)

| Offset | Size | Field |
|-------:|-----:|-------|
| 0x00 | 4 | magic `XRPG` |
| 0x04 | 2 | format version (= 1) |
| 0x06 | 2 | number of party members |
| 0x08 | 4 | gold |
| 0x0C | 4 | play time, seconds |
| 0x10 | 32 × N | characters (see below) |
| end − 4 | 4 | CRC-32 of all preceding bytes |

Character (32 bytes): ASCII name, 16 bytes · `u8` level · `u8` class · `u16` HP · `u16` max HP · `u16` MP · 8 unknown bytes (kept as is).
