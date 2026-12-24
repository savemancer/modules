import { defineModule, isZlib, SaveFormatError, zlibCompress, zlibDecompress, type Field, type SaveFile, resolveText, t } from '@savemancer/sdk';

// MZ: JsonEx.stringify → pako.deflate(json, { to: "string", level: 1 }) → файл в UTF-8 (каждый байт zlib — символ U+0000…U+00FF).
// Поддерживаем и варианты плагинов: сырые байты zlib и несжатый JSON. Записываем в том же виде.
type Encoding = 'utf8-zlib' | 'zlib' | 'json';

const PARAMS = [t('Max HP', 'Макс. HP'), t('Max MP', 'Макс. MP'), t('Attack', 'Атака'), t('Defense', 'Защита'), t('M.Attack', 'Магия'), t('M.Defense', 'Маг. защита'), t('Agility', 'Ловкость'), t('Luck', 'Удача')];
const KINDS = [
  { key: '_items', label: t('Item', 'Предмет') },
  { key: '_weapons', label: t('Weapon', 'Оружие') },
  { key: '_armors', label: t('Armor', 'Броня') },
] as const;

type Json = Record<string, unknown>;

export interface MzActor {
  index: number;
  name: string;
  level: number;
  exp: number;
  hp: number;
  mp: number;
  tp: number;
  params: number[];
}

export interface MzSave {
  gold: number;
  steps: number;
  inventory: { kind: string; labelEn: string; labelRu: string; id: string; count: number }[];
  add: { kind: string; id: number; count: number };
  actors: MzActor[];
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError(t('expected a single *.rmmzsave file', 'ожидается один файл *.rmmzsave'));
  return file;
}

function decode(data: Uint8Array): { json: Json; encoding: Encoding; text: string } {
  let text: string | undefined;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    text = undefined;
  }
  let encoding: Encoding;
  let jsonText: string;
  try {
    if (text?.trimStart().startsWith('{')) {
      encoding = 'json';
      jsonText = text;
    } else if (text && text.charCodeAt(0) === 0x78 && [...text].every((c) => c.charCodeAt(0) <= 0xff)) {
      encoding = 'utf8-zlib';
      jsonText = new TextDecoder().decode(zlibDecompress(Uint8Array.from(text, (c) => c.charCodeAt(0))));
    } else if (isZlib(data)) {
      encoding = 'zlib';
      jsonText = new TextDecoder().decode(zlibDecompress(data));
    } else throw new Error('unknown encoding');
  } catch {
    throw new SaveFormatError(t('this does not look like an RPG Maker MZ save (maybe it is MV — .rpgsave — or encrypted by a plugin)', 'не похоже на сохранение RPG Maker MZ (может, это MV — .rpgsave — или зашифрованный плагином файл)'));
  }
  let json: Json;
  try {
    json = JSON.parse(jsonText) as Json;
  } catch {
    throw new SaveFormatError(t('damaged JSON inside the save', 'повреждённый JSON внутри сохранения'));
  }
  if (!isObject(json.party) || !isObject(json.actors)) throw new SaveFormatError(t('no party data — is this global/config rather than a game save?', 'нет данных отряда — это global/config, а не сохранение игры?'));
  return { json, encoding, text: jsonText };
}

function encode(json: Json, encoding: Encoding): Uint8Array {
  const text = JSON.stringify(json); // JsonEx.stringify — это JSON.stringify поверх объекта, формат совпадает
  if (encoding === 'json') return new TextEncoder().encode(text);
  const zipped = zlibCompress(new TextEncoder().encode(text));
  if (encoding === 'zlib') return zipped;
  let binary = '';
  for (const b of zipped) binary += String.fromCharCode(b);
  return new TextEncoder().encode(binary);
}

const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
/** JsonEx (MV) оборачивает массивы в {"@a": [...]} — поддерживаем на всякий случай и здесь */
const unwrap = (v: unknown): unknown[] => (Array.isArray(v) ? v : isObject(v) && Array.isArray(v['@a']) ? (v['@a'] as unknown[]) : []);
const num = (v: unknown) => (typeof v === 'number' ? v : 0);

function actorsOf(json: Json): Json[] {
  return unwrap((json.actors as Json)._data).map((a) => (isObject(a) ? a : (null as unknown as Json)));
}

function parse(files: SaveFile[]): MzSave {
  const { json } = decode(single(files).data);
  const party = json.party as Json;
  const inventory: MzSave['inventory'] = [];
  for (const k of KINDS) {
    const map = party[k.key];
    if (!isObject(map)) continue;
    for (const [id, count] of Object.entries(map)) if (typeof count === 'number') inventory.push({ kind: k.key, labelEn: resolveText(k.label, 'en'), labelRu: resolveText(k.label, 'ru'), id, count });
  }
  const actors = actorsOf(json).flatMap((a, index): MzActor[] => {
    if (!a) return [];
    const exp = isObject(a._exp) ? num(a._exp[String(a._classId)]) : 0;
    const params = unwrap(a._paramPlus).map(num);
    return [{ index, name: String(a._name ?? `Hero ${index}`), level: num(a._level), exp, hp: num(a._hp), mp: num(a._mp), tp: num(a._tp), params }];
  });
  return { gold: num(party._gold), steps: num(party._steps), inventory, add: { kind: '_items', id: 0, count: 1 }, actors };
}

function serialize(save: MzSave, original: SaveFile[]): SaveFile[] {
  const source = single(original);
  const { json, encoding, text } = decode(source.data);
  const party = json.party as Json;
  party._gold = save.gold;
  if ('_steps' in party) party._steps = save.steps;

  for (const item of save.inventory) {
    const map = party[item.kind];
    if (!isObject(map)) continue;
    if (item.count > 0) map[item.id] = item.count;
    else delete map[item.id];
  }
  if (save.add.id > 0 && save.add.count > 0) {
    const map = (party[save.add.kind] ??= {}) as Json;
    if (isObject(map)) map[String(save.add.id)] = save.add.count;
  }

  const actors = actorsOf(json);
  for (const actor of save.actors) {
    const a = actors[actor.index];
    if (!a) continue;
    a._name = actor.name;
    a._level = actor.level;
    a._hp = actor.hp;
    a._mp = actor.mp;
    if ('_tp' in a) a._tp = actor.tp;
    if (isObject(a._exp)) a._exp[String(a._classId)] = actor.exp;
    const params = unwrap(a._paramPlus);
    actor.params.forEach((v, i) => {
      if (i < params.length) params[i] = v;
    });
  }

  const next = JSON.stringify(json);
  if (next === text || next === JSON.stringify(JSON.parse(text))) return [{ name: source.name, data: source.data }];
  return [{ name: source.name, data: encode(json, encoding) }];
}

function actorFields(i: number, paramsCount: number): Field[] {
  const p = (k: string) => `actors.${i}.${k}`;
  return [
    { kind: 'text', path: p('name'), label: t('Name', 'Имя'), maxLength: 64 },
    {
      kind: 'number', path: p('level'), label: t('Level', 'Уровень'), min: 1, max: 99,
      hint: t('Experience must match the level: if it is too low, the game will lower the level on the next EXP gain. Raising experience is safer.', 'Опыт должен соответствовать уровню: если его мало, при следующем получении опыта игра понизит уровень. Надёжнее поднимать опыт.'),
    },
    { kind: 'number', path: p('exp'), label: t('Experience (current class)', 'Опыт (текущего класса)'), min: 0, max: 99_999_999 },
    { kind: 'number', path: p('hp'), label: 'HP', min: 0, max: 999_999 },
    { kind: 'number', path: p('mp'), label: 'MP', min: 0, max: 9999 },
    { kind: 'number', path: p('tp'), label: 'TP', min: 0, max: 100 },
    {
      kind: 'group', label: t('Stat bonuses', 'Бонусы характеристик'), collapsed: true,
      fields: PARAMS.slice(0, paramsCount).map((label, j): Field => ({ kind: 'number', path: p(`params.${j}`), label, min: -9999, max: 99_999, hint: t("Added to the class's base value", 'Прибавка к базовому значению класса') })),
    },
  ];
}

export default defineModule<MzSave>({
  detect(files) {
    try {
      decode(single(files).data);
      return true;
    } catch {
      return false;
    }
  },

  parse,

  schema(save) {
    return {
      tabs: [
        {
          id: 'party',
          label: t('Party', 'Отряд'),
          fields: [
            { kind: 'number', path: 'gold', label: t('Gold', 'Золото'), min: 0, max: 99_999_999 },
            { kind: 'number', path: 'steps', label: t('Steps', 'Шаги'), min: 0, max: 999_999_999 },
          ],
        },
        {
          id: 'actors',
          label: t('Heroes', 'Герои'),
          fields: save.actors.map((a, i): Field => ({ kind: 'group', label: t(`${a.name} · Lv ${a.level}`, `${a.name} · ур. ${a.level}`), fields: actorFields(i, a.params.length) })),
        },
        {
          id: 'items',
          label: t('Inventory', 'Инвентарь'),
          fields: [
            {
              kind: 'list', path: 'inventory', label: t('In the bag (0 removes the item)', 'Что есть в сумке (0 — убрать)'), itemLabel: t('{labelEn} #{id}: {count}', '{labelRu} #{id}: {count}'),
              fields: [{ kind: 'number', path: 'count', label: t('Count', 'Количество'), min: 0, max: 99 }],
            },
            {
              kind: 'group', label: t("Add by ID from the game's database", 'Добавить по ID из базы игры'),
              fields: [
                { kind: 'select', path: 'add.kind', label: t('Type', 'Тип'), options: KINDS.map((k) => ({ value: k.key, label: k.label })) },
                { kind: 'number', path: 'add.id', label: 'ID', min: 0, max: 9999, hint: t("The number from the game's database; 0 adds nothing. The module does not know item names.", 'Номер из базы данных игры; 0 — ничего не добавлять. Названия модуль не знает.') },
                { kind: 'number', path: 'add.count', label: t('Count', 'Количество'), min: 1, max: 99 },
              ],
            },
          ],
        },
      ],
    };
  },

  serialize,
});
