# Hollow Knight

PC version (Steam/GOG, Windows/Linux/macOS). Switch and console saves are not encrypted the same way and are not supported.

## `user*.dat` format

1. A .NET BinaryFormatter header (22 bytes: `00 01 00 00 00 FF FF FF FF 01 00 … 06 01 00 00 00`).
2. The string length as a 7-bit varint (LengthPrefixedString).
3. A base64 string of AES-256-ECB with PKCS#7, key `UKu52ePUBwetZ9wNX88o54dnfKRu0T1l` (publicly known).
4. The byte `0x0B`.

Inside is Unity JSON (`{"playerData":{…},"sceneData":{…}}`). The module changes only the values of the fields it needs;
the rest of the text (including number formatting) is kept as is, and an unchanged save returns the original bytes.

The format is described after the open-source editor [bloodorca/hollow](https://github.com/bloodorca/hollow) (no code was copied).

## Status

**experimental**: tests on a synthetic save built by an independent encoder (`node:crypto`).
Needs checking on real saves: the `playerData` field names and charm numbering come from public sources.
The editor shows only the fields that actually exist in the file.
