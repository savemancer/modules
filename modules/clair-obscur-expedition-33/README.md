# Clair Obscur: Expedition 33

Steam version (Unreal Engine 5.4.4). Tested on 22 act I saves.

## Where the saves are

`%LOCALAPPDATA%\Sandfall\Saved\SaveGames\<Steam ID>\EXPEDITION_0.sav` is the main slot,
`Backup\` holds the game's own backups. `SavesContainer.sav` is only the index for the load menu
(time, map, party); there is no need to change it.

## Format

GVAS (UE 5.4, UE5 file version 1012) with "complete type names" in property tags — parsed by the shared
`parseGvas` from the SDK; parse → serialize gives back the original file byte for byte on every tested save.

| Property | Type | What it is |
|---|---|---|
| `Gold` | Int | gold |
| `CharactersCollection` | Map<Name, S_jRPG_CharacterSaveState> | characters: `CurrentLevel`, `CurrentExperience` (progress within the level), `AssignedAttributePoints` |
| `InventoryItems` | Map<Name, Int> | every item: materials, consumables, weapons, Pictos, cosmetics |
| `TimePlayed` | Double | play time, seconds |

Gustave's internal name is `Frey`.

### Observations from saves

- Attribute points: +3 per level (the assigned total = 3 × level for every character once points are spent).
  The game computes free points itself — there is no separate field.
- `ECharacterAttribute`: values 0, 1, 3, 4, 5 are used. The mapping to attributes (Vitality, Might, Agility,
  Defense, Luck) is **an assumption that needs in-game verification**.
- Experience is stored as progress within the level and resets on level-up.

## What can be edited

- gold;
- character level and experience (on a level change experience starts from zero; spend the new attribute points in game);
- assigned attribute points;
- counts of stackable resources. Only resources whose IDs appeared in real saves can be added.

Weapons, Pictos, cosmetics and quest items are not editable (but are kept as is).
