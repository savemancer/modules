# Игры на RPG Maker MZ

Один модуль для всех игр на движке RPG Maker MZ без собственного шифрования сейвов.
Файлы `save/file<N>.rmmzsave` (не `global.rmmzsave` и не `config.rmmzsave`).

## Формат

`JsonEx.stringify(contents)` → `pako.deflate(json, { to: "string", level: 1 })` → строка записывается в файл в UTF-8
(каждый байт потока zlib становится символом U+0000…U+00FF). Описано в
[справочнике по StorageManager MZ](https://github.com/tonbijp/RPGMakerMZ/blob/master/Reference/StorageManager.md).
Модуль также читает сырые байты zlib и несжатый JSON (бывает у плагинов) и записывает файл в том же виде.

Запись — zlib «stored»-блоками (без сжатия): pako.inflate читает такой поток, файл станет больше.
Без изменений возвращаются исходные байты.

| Путь | Что |
|---|---|
| `party._gold`, `party._steps` | золото, шаги |
| `party._items` / `_weapons` / `_armors` | `{ "ID": количество }` |
| `actors._data[i]` | `_name`, `_level`, `_exp[classId]`, `_hp`, `_mp`, `_tp`, `_paramPlus[8]` |

Названий предметов в сейве нет (они в `data/Items.json` игры) — редактор показывает ID.

## Ограничения

- RPG Maker **MV** (`.rpgsave`, LZString) — пока не поддерживается.
- Игры с плагинами шифрования сейвов — не откроются (модуль сообщит об ошибке).
- Уровень героя без подходящего опыта игра может понизить при следующем получении опыта.

## Статус

**experimental** — тесты на синтетическом сейве, сжатом zlib из Python (уровень 1, как в pako).
