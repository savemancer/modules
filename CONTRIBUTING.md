# How to add a game

[English](CONTRIBUTING.md) · [Русский](CONTRIBUTING.ru.md)

## 1. Create a module

```sh
npm run new-module -- <id> "<Game title>"
```

`id` is kebab-case, unique, and includes the part/edition when there are several: `trails-in-the-sky-fc`, `persona-3-reload`.

## 2. Describe the module

`modules/<id>/module.json` holds metadata: platforms, accepted files (`files`) and where users can find them (`saveLocations`). The site shows this before the module code is loaded.

Also fill in the fields for the game page — they are what search engines index:

- `description` — one or two sentences on what the editor can do (up to 300 characters, ideally under 120);
- `features` — a "what you can change" list, 3–6 short items: "Money and XP", "Character levels".

`modules/<id>/src/index.ts` exports four functions:

| Function | What it does |
|----------|--------------|
| `detect(files)` | A quick check that these are saves of this game (magic, size). |
| `parse(files)` | Bytes → a plain object. Throws `SaveFormatError` for an unknown format. |
| `schema(data)` | Which fields to show: tabs, numbers with `min/max`, lists, dropdowns. |
| `serialize(data, original)` | Object → bytes. **Patch a copy of `original`** instead of building the file from scratch: unknown bytes must stay untouched. Don't forget to recompute checksums. |

Optionally `validate(data)` adds checks beyond `min/max` (for example, HP ≤ max HP).

See [modules/example-rpg](modules/example-rpg) for an example.

### Texts in two languages

The site runs in English (`/en/`) and Russian. Give every user-facing text as a pair — English is required:

```ts
import { t } from '@savemancer/sdk';

{ kind: 'number', path: 'gold', label: t('Gold', 'Золото') }
throw new SaveFormatError(t('expected a single .sav file', 'ожидается один файл .sav'));
```

The same goes for `module.json`: `"description": { "en": "…", "ru": "…" }`. A string without Cyrillic (a game title,
an item ID) can stay a plain string. If you don't speak Russian, use the English text for both — a maintainer will translate.
`npm run validate` and `checkSchema` in tests reject Russian text without an English version.
The devkit has an EN/RU switch — check both.

### Rules

- Only `@savemancer/sdk` and relative imports. Need a library (zlib, AES)? Open an issue and we'll add it to the SDK.
- No network, DOM, storage, timers or `eval`. `npm run validate` checks this.
- Data returned by `parse` is plain objects (no classes or functions) — it goes through `postMessage`.
- Encrypted saves are fine if the key is publicly known and used only to read/write the save. We don't accept DRM, anti-cheat or online-check bypasses, or unlocking paid purchases.
- No game assets (images, texts extracted from game files) — only the item/character names the UI needs.

## 3. Tests

Required:

- `roundTrip` — `parse → serialize` without changes gives back the original file byte for byte;
- `checkSchema` — every schema path exists in the data and every text is translated;
- at least one editing test: change a field → save → parse again → the value is there.

Put real saves in `modules/<id>/fixtures/` (up to 1 MB, no nicknames or account data inside).

## 4. Try it for real

```sh
npm run dev
```

Pick the module, drop a save, change some fields, download and **load the save in the game**. In the PR description, say which game version and platform you tested on.

## 5. Pull request

`npm run check` must pass. A maintainer reviews the code (especially `serialize`), runs it on their own saves when possible and merges it. A new module starts as `experimental`; it becomes `stable` after users confirm it works.
