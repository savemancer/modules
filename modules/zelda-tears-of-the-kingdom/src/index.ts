import { defineModule, SaveFormatError, type Field, type SaveFile, t, type Text } from '@savemancer/sdk';
import { ITEMS, type Pouch } from './data';

// progress.sav (game versions 1.0–1.4). Layout as documented by Marc Robledo's editor:
//   0x00  u32 magic 0x01020304
//   0x28  table of (u32 hash, u32 value) pairs; hash = murmur3_32(variable name).
//         Plain numbers are stored in the value; arrays and strings store an offset to
//         [u32 count][count × element] further in the file.
//   The table ends at the entry for MetaData.SaveTypeHash.
// There is no checksum, so values are patched in place.
const MAGIC = 0x01020304;
const MIN_SIZE = 2_307_552; // v1.0
const MAX_SIZE = 4_194_304;
const TABLE_START = 0x28;
const TABLE_END_HASH = 0xa3db7114; // MetaData.SaveTypeHash
const STRING64 = 0x40;

/** MurmurHash3 x86 32-bit, seed 0 — how the game names its save variables */
export function murmur3(text: string): number {
  const data = new TextEncoder().encode(text);
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let h = 0;
  const blocks = data.length & ~3;
  for (let i = 0; i < blocks; i += 4) {
    let k = data[i]! | (data[i + 1]! << 8) | (data[i + 2]! << 16) | (data[i + 3]! << 24);
    k = Math.imul(k, c1);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, c2);
    h ^= k;
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  switch (data.length & 3) {
    case 3:
      k ^= data[blocks + 2]! << 16;
    // falls through
    case 2:
      k ^= data[blocks + 1]! << 8;
    // falls through
    case 1:
      k ^= data[blocks]!;
      k = Math.imul(k, c1);
      k = (k << 15) | (k >>> 17);
      k = Math.imul(k, c2);
      h ^= k;
  }
  h ^= data.length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const VAR = {
  maxLife: 'PlayerStatus.MaxLife', // u32, 4 per heart
  rupees: 'PlayerStatus.CurrentRupee', // u32
  maxStamina: 'PlayerStatus.MaxStamina', // f32, 1000 per wheel
  maxEnergy: 'PlayerStatus.MaxEnergy', // f32, 1000 per battery cell
  ponyPoints: 'HorseInnMemberPoint', // u32
  weaponSlots: 'Pouch.Weapon.ValidNum', // u32 array, element 0
  bowSlots: 'Pouch.Bow.ValidNum',
  shieldSlots: 'Pouch.Shield.ValidNum',
} as const;

const POUCH_VARS: Record<Pouch, string> = {
  arrows: 'Pouch.Arrow.Content',
  materials: 'Pouch.Material.Content',
  devices: 'Pouch.SpecialParts.Content',
  key: 'Pouch.KeyItem.Content',
};
const POUCHES = Object.keys(POUCH_VARS) as Pouch[];
const POUCH_LABELS: Record<Pouch, Text> = {
  arrows: t('Arrows', 'Стрелы'),
  materials: t('Materials', 'Материалы'),
  devices: t('Zonai devices', 'Устройства зонаи'),
  key: t('Key items: Korok seeds, Zonaite, crystals and more', 'Ключевые предметы: семена короков, зонаит, кристаллы и другое'),
};

const ITEM_BY_ID = new Map(ITEMS.map((item) => [item[0], item]));
const KEY_COUNTABLE = new Set(ITEMS.filter((item) => item[3] === 'key').map((item) => item[0]));

// 1 wheel … 3 wheels in fifths, as in the game
const STAMINA_STEPS = Array.from({ length: 11 }, (_, i) => 1000 + i * 200);
const SLOT_LIMITS = { weaponSlots: [9, 20], bowSlots: [5, 14], shieldSlots: [4, 20] } as const;

export interface PouchItem {
  id: string;
  count: number;
}

export interface TotkSave {
  rupees: number;
  hearts: number;
  stamina: number;
  battery: number;
  ponyPoints: number;
  weaponSlots: number;
  bowSlots: number;
  shieldSlots: number;
  /** Only filled slots, in pouch order; `slot` is the index in the save arrays */
  pouches: Record<Pouch, (PouchItem & { slot: number })[]>;
}

/** Offsets of the variables this module uses: where the value (or the pointer) is */
interface Layout {
  view: DataView;
  value: Map<number, number>;
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError(t('expected a single progress.sav file', 'ожидается один файл progress.sav'));
  return file;
}

function layout(data: Uint8Array): Layout {
  if (data.byteLength < MIN_SIZE || data.byteLength >= MAX_SIZE) {
    throw new SaveFormatError(t(`size is ${data.byteLength} bytes — not a Tears of the Kingdom progress.sav`, `размер ${data.byteLength} байт — это не progress.sav из Tears of the Kingdom`));
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== MAGIC) throw new SaveFormatError(t('not a Tears of the Kingdom save: wrong header', 'это не сейв Tears of the Kingdom: неверный заголовок'));
  const value = new Map<number, number>();
  for (let i = TABLE_START; i + 8 <= data.byteLength; i += 8) {
    const hash = view.getUint32(i, true);
    if (hash === TABLE_END_HASH) return { view, value };
    value.set(hash, i + 4);
  }
  throw new SaveFormatError(t('the variable table has no end marker', 'у таблицы переменных нет конца'));
}

function at(l: Layout, name: string): number {
  const offset = l.value.get(murmur3(name));
  if (offset === undefined) throw new SaveFormatError(t(`variable ${name} is missing`, `в сейве нет переменной ${name}`));
  return offset;
}

/** Start of an array: [u32 count][elements] */
function array(l: Layout, name: string, elementSize: number): { count: number; start: number } {
  const ptr = l.view.getUint32(at(l, name), true);
  if (ptr + 4 > l.view.byteLength) throw new SaveFormatError(t(`${name} points outside the file`, `${name} указывает за пределы файла`));
  const count = l.view.getUint32(ptr, true);
  if (ptr + 4 + count * elementSize > l.view.byteLength) throw new SaveFormatError(t(`${name} is longer than the file`, `${name} длиннее файла`));
  return { count, start: ptr + 4 };
}

function readString64(view: DataView, offset: number): string {
  let s = '';
  for (let i = 0; i < STRING64; i++) {
    const c = view.getUint8(offset + i);
    if (!c) break;
    s += String.fromCharCode(c);
  }
  return s;
}

function readPouch(l: Layout, pouch: Pouch): TotkSave['pouches'][Pouch] {
  const names = array(l, `${POUCH_VARS[pouch]}.Name`, STRING64);
  const counts = array(l, `${POUCH_VARS[pouch]}.StockNum`, 4);
  const items: TotkSave['pouches'][Pouch] = [];
  for (let slot = 0; slot < Math.min(names.count, counts.count); slot++) {
    const id = readString64(l.view, names.start + slot * STRING64);
    if (!id) break; // slots are filled from the start
    if (pouch === 'key' && !KEY_COUNTABLE.has(id)) continue; // the rest of key items have no count
    items.push({ slot, id, count: l.view.getInt32(counts.start + slot * 4, true) });
  }
  return items;
}

function parse(files: SaveFile[]): TotkSave {
  const l = layout(single(files).data);
  const u32 = (name: string) => l.view.getUint32(at(l, name), true);
  const f32 = (name: string) => l.view.getFloat32(at(l, name), true);
  const firstOf = (name: string) => {
    const a = array(l, name, 4);
    if (a.count < 1) throw new SaveFormatError(t(`${name} is empty`, `${name} пуст`));
    return l.view.getUint32(a.start, true);
  };
  return {
    rupees: u32(VAR.rupees),
    hearts: u32(VAR.maxLife) / 4,
    stamina: f32(VAR.maxStamina),
    battery: f32(VAR.maxEnergy),
    ponyPoints: u32(VAR.ponyPoints),
    weaponSlots: firstOf(VAR.weaponSlots),
    bowSlots: firstOf(VAR.bowSlots),
    shieldSlots: firstOf(VAR.shieldSlots),
    pouches: Object.fromEntries(POUCHES.map((p) => [p, readPouch(l, p)])) as TotkSave['pouches'],
  };
}

function serialize(save: TotkSave, original: SaveFile[]): SaveFile[] {
  const source = single(original);
  const before = parse(original);
  const out = source.data.slice();
  const l = layout(out);
  const v = l.view;
  // Only what was changed is written, so untouched values (and float bits) stay exactly as they were
  const changed = <K extends keyof TotkSave>(key: K) => save[key] !== before[key];

  if (changed('rupees')) v.setUint32(at(l, VAR.rupees), save.rupees, true);
  if (changed('hearts')) v.setUint32(at(l, VAR.maxLife), Math.round(save.hearts * 4), true);
  if (changed('stamina')) v.setFloat32(at(l, VAR.maxStamina), save.stamina, true);
  if (changed('battery')) v.setFloat32(at(l, VAR.maxEnergy), save.battery, true);
  if (changed('ponyPoints')) v.setUint32(at(l, VAR.ponyPoints), save.ponyPoints, true);
  for (const key of ['weaponSlots', 'bowSlots', 'shieldSlots'] as const) {
    if (changed(key)) v.setUint32(array(l, VAR[key], 4).start, save[key], true);
  }

  for (const pouch of POUCHES) {
    const counts = array(l, `${POUCH_VARS[pouch]}.StockNum`, 4);
    const old = new Map(before.pouches[pouch].map((item) => [item.slot, item]));
    for (const item of save.pouches[pouch]) {
      const prev = old.get(item.slot);
      if (!prev || prev.id !== item.id) throw new SaveFormatError(t(`pouch ${pouch} changed shape — reload the save`, `сумка ${pouch} изменилась — откройте сейв заново`));
      if (item.count !== prev.count) v.setInt32(counts.start + item.slot * 4, item.count, true);
    }
  }
  return [{ name: source.name, data: out }];
}

function itemName(id: string): Text {
  const item = ITEM_BY_ID.get(id);
  return item ? t(item[1], item[2]) : id;
}

function pouchFields(save: TotkSave): Field[] {
  return POUCHES.filter((p) => save.pouches[p].length).map((pouch) => ({
    kind: 'group',
    label: POUCH_LABELS[pouch],
    collapsed: pouch === 'materials',
    fields: save.pouches[pouch].map((item, i): Field => ({
      kind: 'number',
      path: `pouches.${pouch}.${i}.count`,
      label: itemName(item.id),
      min: 0,
      // Never below what the save already holds (mods, glitches)
      max: Math.max(ITEM_BY_ID.get(item.id)?.[4] ?? 999, item.count),
      integer: true,
    })),
  }));
}

function wheelsLabel(value: number): Text {
  const fifths = Math.round((value - 1000) / 200);
  const wheels = 1 + Math.floor(fifths / 5);
  const rest = fifths % 5;
  const en = `${wheels} wheel${wheels > 1 ? 's' : ''}${rest ? ` + ${rest}/5` : ''}`;
  const ru = `${wheels} ${wheels === 1 ? 'круг' : 'круга'}${rest ? ` + ${rest}/5` : ''}`;
  return t(en, ru);
}

export default defineModule<TotkSave>({
  detect(files) {
    const file = files[0];
    if (files.length !== 1 || !file) return false;
    try {
      const l = layout(file.data);
      return l.value.has(murmur3(VAR.maxLife)) && l.value.has(murmur3(VAR.rupees));
    } catch {
      return false;
    }
  },

  parse,

  schema(save) {
    const staminaOptions = STAMINA_STEPS.map((value) => ({ value, label: wheelsLabel(value) }));
    // Mods and old cheats can leave a value outside the list: keep it selectable
    if (!STAMINA_STEPS.includes(save.stamina)) staminaOptions.push({ value: save.stamina, label: t(`${save.stamina} (unusual value)`, `${save.stamina} (необычное значение)`) });
    const slots = (key: keyof typeof SLOT_LIMITS, label: Text): Field => ({ kind: 'number', path: key, label, min: SLOT_LIMITS[key][0], max: SLOT_LIMITS[key][1], integer: true });
    return {
      tabs: [
        {
          id: 'general',
          label: t('General', 'Общее'),
          fields: [
            { kind: 'number', path: 'rupees', label: t('Rupees', 'Рупии'), min: 0, max: 999_999, integer: true },
            { kind: 'number', path: 'hearts', label: t('Heart containers', 'Сердца'), min: 1, max: 40, integer: true, hint: t('Up to 40; the game shows extra hearts in a second row', 'До 40; лишние сердца игра покажет во втором ряду') },
            { kind: 'select', path: 'stamina', label: t('Stamina', 'Выносливость'), options: staminaOptions },
            { kind: 'number', path: 'battery', label: t('Zonai battery', 'Батарея зонаи'), min: 3000, max: 48_000, integer: true, hint: t('1000 = one cell; the game starts with 3000', '1000 = одна ячейка; в начале игры 3000') },
            { kind: 'number', path: 'ponyPoints', label: t('Pony Points', 'Очки конюшни'), min: 0, max: 999_999, integer: true },
            {
              kind: 'group',
              label: t('Inventory size', 'Размер инвентаря'),
              fields: [slots('weaponSlots', t('Weapon slots', 'Ячейки оружия')), slots('bowSlots', t('Bow slots', 'Ячейки луков')), slots('shieldSlots', t('Shield slots', 'Ячейки щитов'))],
            },
          ],
        },
        {
          id: 'items',
          label: t('Items', 'Предметы'),
          fields: pouchFields(save),
        },
      ],
    };
  },

  validate(save) {
    const issues = [];
    if (!Number.isInteger(save.hearts)) issues.push({ path: 'hearts', message: t('hearts must be whole', 'число сердец должно быть целым'), severity: 'error' as const });
    for (const pouch of POUCHES) {
      save.pouches[pouch].forEach((item, i) => {
        if (item.count === 0 && pouch !== 'key') {
          issues.push({ path: `pouches.${pouch}.${i}.count`, message: t('0 leaves an empty stack in the pouch; the game usually removes it on its own', '0 оставит пустую ячейку; игра обычно убирает её сама'), severity: 'warning' as const });
        }
      });
    }
    return issues;
  },

  serialize,
});
