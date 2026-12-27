import { BinaryReader, BinaryWriter, defineModule, SaveFormatError, type Field, type SaveFile, t, type Text } from '@savemancer/sdk';
import { EXP_TABLE, GROWTH, ITEMS, MAX_LEVEL, type ItemCategory } from './data';

// Save file layout (Steam version, ed6_win2.exe). No checksum (same engine as FC).
const SAVE_SIZE = 177184;
const OFF_LINEUP = 0x1f42c; // 8 × u32: character id or 0xFF
const OFF_CHARS = 0x1f44c; // 16 records of 60 bytes
const CHAR_SIZE = 60;
const OFF_INVENTORY = 0x22ecc; // 2048 × (u16 id, u16 count), no gaps
const INV_SLOTS = 2048;
const OFF_MIRA = 0x2534c; // u32
const OFF_SEPITH = 0x25354; // 7 × u32

// Record order (the id at +0x38 of each record matches it)
const CHAR_NAMES = [
  'Estelle', 'Joshua', 'Scherazard', 'Olivier', 'Kloe', 'Agate', 'Tita', 'Zin',
  'Kevin', 'Anelace', 'Josette', 'Richard', 'Kanone', 'Kurt', 'Julia', 'Mueller',
];
const SEPITH = ['earth', 'water', 'fire', 'wind', 'time', 'space', 'mirage'] as const;
const SEPITH_LABELS: Record<Sepith, Text> = {
  earth: t('Earth', 'Земля'), water: t('Water', 'Вода'), fire: t('Fire', 'Огонь'), wind: t('Wind', 'Ветер'), time: t('Time', 'Время'), space: t('Space', 'Пространство'), mirage: t('Mirage', 'Мираж'),
};
const CATEGORY_LABELS: Record<ItemCategory, Text> = {
  weapon: t('Weapons', 'Оружие'), armor: t('Armor and boots', 'Броня и обувь'), accessory: t('Accessories', 'Аксессуары'), food: t('Food', 'Еда'), medicine: t('Medicine', 'Лекарства'),
  book: t('Books', 'Книги'), quartz: t('Quartz', 'Кварц'), ingredient: t('Ingredients', 'Ингредиенты'), fishing: t('Fish and fishing rods', 'Рыба и удочки'),
  key: t('Key items — careful, they can break progression', 'Сюжетные предметы — осторожно, могут сломать прохождение'),
};

type Sepith = (typeof SEPITH)[number];

// Character record fields: offset in the record and size
const CHAR_FIELDS = [
  ['level', 0, 2], ['hpMax', 4, 4], ['hp', 8, 4], ['epMax', 12, 2], ['ep', 14, 2], ['cp', 16, 2], ['exp', 20, 4],
  ['str', 24, 2], ['def', 26, 2], ['ats', 28, 2], ['adf', 30, 2], ['dex', 32, 2], ['agl', 34, 2], ['mov', 36, 2],
  ['spd', 38, 2], ['cpMax', 40, 2],
] as const;
type CharKey = (typeof CHAR_FIELDS)[number][0];
// Same order as GROWTH: [HP, STR, DEF, ATS, ADF, DEX, AGL, MOV, SPD]
const GROWTH_KEYS = ['hpMax', 'str', 'def', 'ats', 'adf', 'dex', 'agl', 'mov', 'spd'] as const;
const MAX_HP = 99_999;

export type Character = Record<CharKey, number> & { name: string; inParty: boolean };

export interface SkySave {
  mira: number;
  sepith: Record<Sepith, number>;
  chars: Character[];
  /** Count of every known item, keyed `i<id>`; 0 means the item is absent */
  inventory: Record<string, number>;
  /** Items missing from the table: written back as they are */
  unknownItems: { id: number; count: number }[];
}

const ITEM_BY_ID = new Map(ITEMS.map((item) => [item[0], item]));
const itemKey = (id: number) => `i${id}`;

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError(t('expected a single save file (.sav)', 'ожидается один файл сохранения (.sav)'));
  if (file.data.byteLength !== SAVE_SIZE) throw new SaveFormatError(t(`size is ${file.data.byteLength} bytes, expected ${SAVE_SIZE}`, `размер ${file.data.byteLength} байт, ожидается ${SAVE_SIZE}`));
  return file;
}

function readInventory(r: BinaryReader): { id: number; count: number }[] {
  r.seek(OFF_INVENTORY);
  const slots: { id: number; count: number }[] = [];
  for (let i = 0; i < INV_SLOTS; i++) {
    const id = r.u16();
    const count = r.u16();
    if (id) slots.push({ id, count });
  }
  return slots;
}

function parse(files: SaveFile[]): SkySave {
  const r = new BinaryReader(single(files).data);

  const lineup = new Set<number>();
  r.seek(OFF_LINEUP);
  for (let i = 0; i < 8; i++) {
    const id = r.u32();
    if (id < CHAR_NAMES.length) lineup.add(id);
    else if (id !== 0xff) throw new SaveFormatError(t(`unexpected party member: ${id}`, `неожиданный состав отряда: ${id}`));
  }

  const chars = CHAR_NAMES.map((name, i) => {
    const c = { name, inParty: lineup.has(i) } as Character;
    for (const [key, offset, size] of CHAR_FIELDS) {
      r.seek(OFF_CHARS + i * CHAR_SIZE + offset);
      c[key] = size === 4 ? r.u32() : r.u16();
    }
    if (c.level < 1 || c.level > 200) throw new SaveFormatError(t(`implausible level for ${name}: ${c.level}`, `неправдоподобный уровень ${name}: ${c.level}`));
    return c;
  });

  const inventory: Record<string, number> = {};
  for (const [id] of ITEMS) inventory[itemKey(id)] = 0;
  const unknownItems: SkySave['unknownItems'] = [];
  for (const slot of readInventory(r)) {
    if (ITEM_BY_ID.has(slot.id)) inventory[itemKey(slot.id)] = slot.count;
    else unknownItems.push(slot);
  }

  r.seek(OFF_SEPITH);
  const sepith = Object.fromEntries(SEPITH.map((s) => [s, r.u32()])) as Record<Sepith, number>;
  return { mira: r.seek(OFF_MIRA).u32(), sepith, chars, inventory, unknownItems };
}

/**
 * Level change: EXP snaps to the level threshold, HP and stats follow the game's growth table
 * while keeping equipment bonuses. Values the user changed by hand are left alone.
 */
function applyLevelChange(c: Character, before: Character, charIndex: number): void {
  if (c.level === before.level) return;
  if (c.exp === before.exp && c.level <= MAX_LEVEL) c.exp = EXP_TABLE[c.level]!;

  const growth = GROWTH[charIndex]!;
  const from = growth[before.level];
  const to = growth[c.level];
  if (from && to) {
    GROWTH_KEYS.forEach((key, i) => {
      const limit = key === 'hpMax' ? MAX_HP : 0xffff;
      if (c[key] === before[key]) c[key] = Math.max(0, Math.min(limit, to[i]! + (before[key] - from[i]!)));
    });
  }
  if (c.hp === before.hp) c.hp = c.hpMax;
  if (c.ep === before.ep) c.ep = c.epMax;
}

function serialize(save: SkySave, original: SaveFile[]): SaveFile[] {
  const source = single(original);
  const before = parse(original);
  const out = source.data.slice();
  const w = new BinaryWriter(out);

  w.seek(OFF_MIRA).u32(save.mira);
  w.seek(OFF_SEPITH);
  for (const s of SEPITH) w.u32(save.sepith[s]);

  save.chars.forEach((c, i) => {
    const updated = { ...c };
    applyLevelChange(updated, before.chars[i]!, i);
    for (const [key, offset, size] of CHAR_FIELDS) {
      w.seek(OFF_CHARS + i * CHAR_SIZE + offset);
      if (size === 4) w.u32(updated[key]);
      else w.u16(updated[key]);
    }
  });

  // Inventory: existing items keep their order, new ones go to the end by ascending id
  const slots: { id: number; count: number }[] = [];
  const seen = new Set<number>();
  for (const slot of readInventory(new BinaryReader(source.data))) {
    seen.add(slot.id);
    const count = ITEM_BY_ID.has(slot.id) ? (save.inventory[itemKey(slot.id)] ?? 0) : slot.count;
    if (count > 0) slots.push({ id: slot.id, count });
  }
  for (const [id] of ITEMS) {
    const count = save.inventory[itemKey(id)] ?? 0;
    if (!seen.has(id) && count > 0) slots.push({ id, count });
  }
  if (slots.length > INV_SLOTS) throw new SaveFormatError(t(`too many different items: ${slots.length} > ${INV_SLOTS}`, `слишком много разных предметов: ${slots.length} > ${INV_SLOTS}`));
  w.seek(OFF_INVENTORY).write(new Uint8Array(INV_SLOTS * 4));
  w.seek(OFF_INVENTORY);
  for (const slot of slots) w.u16(slot.id).u16(slot.count);

  return [{ name: source.name, data: out }];
}

function characterFields(i: number): Field[] {
  const p = (key: CharKey) => `chars.${i}.${key}`;
  const value = (key: CharKey, label: Text, max = 9999): Field => ({ kind: 'number', path: p(key), label, min: 0, max });
  // The game recalculates maximums and stats on load (level + equipment); the file holds a cache.
  const derived = (key: CharKey, label: Text): Field => ({ kind: 'number', path: p(key), label, readonly: true });
  return [
    {
      kind: 'number', path: p('level'), label: t('Level', 'Уровень'), min: 1, max: MAX_LEVEL,
      hint: t('EXP snaps to the level threshold and HP to the expected maximum (unless you edited them)', 'EXP встанет на порог уровня, HP — на ожидаемый максимум (если вы не меняли их вручную)'),
    },
    value('exp', 'EXP', 9_999_999),
    value('hp', 'HP', MAX_HP),
    value('ep', 'EP'),
    value('cp', 'CP', 200),
    {
      kind: 'group', label: t('Stats — the game recalculates them from level and equipment', 'Характеристики — игра пересчитывает сама по уровню и экипировке'), collapsed: true,
      fields: [
        derived('hpMax', t('Max HP', 'HP макс.')), derived('epMax', t('Max EP', 'EP макс.')), derived('cpMax', t('Max CP', 'CP макс.')),
        derived('str', 'STR'), derived('def', 'DEF'), derived('ats', 'ATS'), derived('adf', 'ADF'),
        derived('dex', 'DEX'), derived('agl', 'AGL'), derived('mov', 'MOV'), derived('spd', 'SPD'),
      ],
    },
  ];
}

function inventoryGroups(): Field[] {
  return (Object.keys(CATEGORY_LABELS) as ItemCategory[]).map((cat) => ({
    kind: 'group',
    label: CATEGORY_LABELS[cat],
    collapsed: true,
    fields: ITEMS.filter((item) => item[3] === cat).map(([id, name, max]): Field => ({
      kind: 'number', path: `inventory.${itemKey(id)}`, label: name, min: 0, max,
    })),
  }));
}

export default defineModule<SkySave>({
  detect(files) {
    const file = files[0];
    if (files.length !== 1 || !file || file.data.byteLength !== SAVE_SIZE) return false;
    const view = new DataView(file.data.buffer, file.data.byteOffset, file.data.byteLength);
    for (let i = 0; i < 8; i++) {
      const id = view.getUint32(OFF_LINEUP + i * 4, true);
      if (id >= CHAR_NAMES.length && id !== 0xff) return false;
    }
    // Each character record ends with its own id
    for (let i = 0; i < CHAR_NAMES.length; i++) {
      if (view.getUint16(OFF_CHARS + i * CHAR_SIZE + 56, true) !== i) return false;
    }
    return true;
  },

  parse,

  schema(save) {
    return {
      tabs: [
        {
          id: 'general',
          label: t('General', 'Общее'),
          fields: [
            { kind: 'number', path: 'mira', label: t('Mira', 'Мира'), min: 0, max: 9_999_999 },
            {
              kind: 'group', label: t('Sepith', 'Сепиты'),
              fields: SEPITH.map((s): Field => ({ kind: 'number', path: `sepith.${s}`, label: SEPITH_LABELS[s], min: 0, max: 9999 })),
            },
          ],
        },
        {
          id: 'chars',
          label: t('Characters', 'Персонажи'),
          fields: save.chars.map((c, i): Field => ({
            kind: 'group',
            label: c.inParty ? t(`${c.name} · in party`, `${c.name} · в отряде`) : c.name,
            collapsed: !c.inParty,
            fields: characterFields(i),
          })),
        },
        { id: 'items', label: t('Items', 'Предметы'), fields: inventoryGroups() },
      ],
    };
  },

  validate(save) {
    return save.chars.flatMap((c, i) => [
      ...(c.hp > c.hpMax ? [{ path: `chars.${i}.hp`, message: t('HP is above the maximum', 'HP больше максимума'), severity: 'warning' as const }] : []),
      ...(c.ep > c.epMax ? [{ path: `chars.${i}.ep`, message: t('EP is above the maximum', 'EP больше максимума'), severity: 'warning' as const }] : []),
      ...(c.cp > c.cpMax && c.cpMax > 0 ? [{ path: `chars.${i}.cp`, message: t('CP is above the maximum', 'CP больше максимума'), severity: 'warning' as const }] : []),
    ]);
  },

  serialize,
});
