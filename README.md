<p align="center"><img src="brand/logo.svg" alt="Savemancer" width="360" /></p>

# Savemancer Modules

[English](README.md) · [Русский](README.ru.md)

Open-source game modules for [Savemancer](https://savemancer.com/en/), an online game save editor.

The site and API are closed source; all the game-specific logic lives here, under the MIT license.
Don't see your game? Write a module — after a review it will appear on the site.

## How it works

```
 user's browser
 ┌──────────────────────────────────────────────────────────┐
 │  site UI (closed)               Web Worker (no network)   │
 │  ┌───────────────┐  files  ┌──────────────────────────┐   │
 │  │ pick a game   │ ──────▶ │ game module (this repo)  │   │
 │  │ form by schema│ ◀────── │ parse → schema           │   │
 │  │ "download"    │ ──────▶ │ serialize → new bytes    │   │
 │  └───────────────┘         └──────────────────────────┘   │
 └──────────────────────────────────────────────────────────┘
```

- **The save never leaves the user's computer.** Modules run in the browser; the server only sees the module catalog.
- **Modules don't build UI.** They describe fields with a declarative schema (`number`, `text`, `select`, `list`…), and the site renders the form.
- **The site is bilingual (English and Russian).** Every user-facing text in a module is a pair: `t('Gold', 'Золото')`.
- **A module is pure functions over bytes:** no network, DOM or timers. This is checked statically (`npm run validate`) and enforced by a sandbox on the site.

## Quick start

```sh
npm install
npm run new-module -- persona-3-reload "Persona 3 Reload"
npm run dev        # devkit at http://localhost:5173 — open your save and try the editor
npm run check      # validation + types + tests — the same as CI
```

Details are in [CONTRIBUTING.md](CONTRIBUTING.md). Internals (in Russian): [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), deployment: [docs/DEPLOY.md](docs/DEPLOY.md).

## Layout

| Path | What it is |
|------|------------|
| `packages/sdk` | Module contract, `BinaryReader/Writer`, checksums, zlib/gzip, AES, NBT, GVAS (Unreal), translations `t()`, test helpers |
| `packages/devkit` | Local editor for developing modules, with an EN/RU switch |
| `modules/<id>` | Game modules |
| `modules/example-rpg` | Tutorial module for a made-up format |
| `templates/module` | Template for `npm run new-module` |
| `scripts/` | Validation, building `dist/registry.json` |

## License

MIT. By opening a PR you agree to distribute your module under the MIT license.
