import { defineModule, gzipCompress, gzipDecompress, isGzip, nbtGet, parseNbt, SaveFormatError, serializeNbt, type Field, type NbtTag, type SaveFile, t, type Text } from '@savemancer/sdk';

// level.dat / playerdata/*.dat — NBT (big-endian), обычно в gzip. Правим значения тегов, структура не меняется.

type Kind = 'int' | 'byte' | 'bool' | 'float' | 'long' | 'string';
interface Spec {
  key: string;
  kind: Kind;
  label: Text;
  min?: number;
  max?: number;
  options?: { value: number; label: Text }[];
  hint?: Text;
}

const GAME_MODES = [
  { value: 0, label: t('Survival', 'Выживание') },
  { value: 1, label: t('Creative', 'Творческий') },
  { value: 2, label: t('Adventure', 'Приключение') },
  { value: 3, label: t('Spectator', 'Наблюдатель') },
];

const WORLD: Spec[] = [
  { key: 'LevelName', kind: 'string', label: t('World name', 'Название мира') },
  { key: 'GameType', kind: 'int', label: t('Game mode', 'Режим игры'), options: GAME_MODES },
  { key: 'Difficulty', kind: 'byte', label: t('Difficulty', 'Сложность'), options: [{ value: 0, label: t('Peaceful', 'Мирная') }, { value: 1, label: t('Easy', 'Лёгкая') }, { value: 2, label: t('Normal', 'Нормальная') }, { value: 3, label: t('Hard', 'Сложная') }] },
  { key: 'allowCommands', kind: 'bool', label: t('Cheats (commands)', 'Читы (команды)') },
  { key: 'hardcore', kind: 'bool', label: t('Hardcore', 'Хардкор') },
  { key: 'DayTime', kind: 'long', label: t('Time of day (ticks)', 'Время суток (тики)'), min: 0, max: 2 ** 52, hint: t('0 — sunrise, 6000 — noon, 13000 — night; 24000 ticks = one day', '0 — рассвет, 6000 — полдень, 13000 — ночь; 24000 тиков = сутки') },
  { key: 'raining', kind: 'bool', label: t('Rain', 'Дождь') },
  { key: 'thundering', kind: 'bool', label: t('Thunderstorm', 'Гроза') },
];

const PLAYER: Spec[] = [
  { key: 'playerGameType', kind: 'int', label: t('Player game mode', 'Режим игрока'), options: GAME_MODES },
  { key: 'XpLevel', kind: 'int', label: t('XP level', 'Уровень опыта'), min: 0, max: 21_863 },
  { key: 'Health', kind: 'float', label: t('Health', 'Здоровье'), min: 0, max: 1024, hint: t('20 = 10 hearts', '20 = 10 сердец') },
  { key: 'foodLevel', kind: 'int', label: t('Hunger', 'Сытость'), min: 0, max: 20 },
  { key: 'foodSaturationLevel', kind: 'float', label: t('Saturation', 'Насыщение'), min: 0, max: 20 },
];

export interface McSave {
  world: Record<string, number | boolean | string>;
  player: Record<string, number | boolean | string>;
}

interface Loaded {
  root: ReturnType<typeof parseNbt>;
  gzipped: boolean;
  world?: NbtTag;
  player?: NbtTag;
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError(t('expected a single level.dat or playerdata/*.dat file', 'ожидается один файл level.dat или playerdata/*.dat'));
  return file;
}

function load(data: Uint8Array): Loaded {
  const gzipped = isGzip(data);
  let raw = data;
  if (gzipped) {
    try {
      raw = gzipDecompress(data);
    } catch {
      throw new SaveFormatError(t('damaged gzip', 'повреждённый gzip'));
    }
  }
  const root = parseNbt(raw);
  const world = nbtGet(root.tag, 'Data');
  // level.dat: Data + Data.Player; playerdata/<UUID>.dat: поля игрока в корне
  const player = world ? nbtGet(world, 'Player') : nbtGet(root.tag, 'XpLevel') ? root.tag : undefined;
  if (!world && !player) throw new SaveFormatError(t('this is neither level.dat nor a player file', 'это не level.dat и не файл игрока'));
  return { root, gzipped, world, player };
}

function readTag(tag: NbtTag | undefined, spec: Spec): number | boolean | string | undefined {
  if (!tag) return undefined;
  switch (spec.kind) {
    case 'string': return tag.type === 8 ? tag.value : undefined;
    case 'bool': return tag.type === 1 ? tag.value !== 0 : undefined;
    case 'byte': return tag.type === 1 ? tag.value : undefined;
    case 'int': return tag.type === 3 ? tag.value : undefined;
    case 'float': return tag.type === 5 ? Math.round(tag.value * 1000) / 1000 : undefined;
    case 'long': return tag.type === 4 ? Number(tag.value) : undefined;
  }
}

function writeTag(tag: NbtTag | undefined, spec: Spec, value: number | boolean | string): void {
  if (!tag || readTag(tag, spec) === value) return;
  if (spec.kind === 'string' && tag.type === 8) tag.value = String(value);
  else if (spec.kind === 'bool' && tag.type === 1) tag.value = value ? 1 : 0;
  else if ((spec.kind === 'byte' && tag.type === 1) || (spec.kind === 'int' && tag.type === 3) || (spec.kind === 'float' && tag.type === 5)) tag.value = Number(value);
  else if (spec.kind === 'long' && tag.type === 4) tag.value = BigInt(Math.trunc(Number(value)));
}

function collect(container: NbtTag | undefined, specs: Spec[]): Record<string, number | boolean | string> {
  const out: Record<string, number | boolean | string> = {};
  for (const s of specs) {
    const v = readTag(nbtGet(container, s.key), s);
    if (v !== undefined) out[s.key] = v;
  }
  return out;
}

function fields(prefix: 'world' | 'player', specs: Spec[], values: Record<string, unknown>): Field[] {
  return specs.filter((s) => s.key in values).map((s): Field => {
    const path = `${prefix}.${s.key}`;
    if (s.kind === 'string') return { kind: 'text', path, label: s.label, maxLength: 64 };
    if (s.kind === 'bool') return { kind: 'toggle', path, label: s.label };
    if (s.options) return { kind: 'select', path, label: s.label, options: s.options };
    return { kind: 'number', path, label: s.label, min: s.min, max: s.max, integer: s.kind !== 'float', hint: s.hint };
  });
}

export default defineModule<McSave>({
  detect(files) {
    try {
      load(single(files).data);
      return true;
    } catch {
      return false;
    }
  },

  parse(files) {
    const { world, player } = load(single(files).data);
    return { world: world ? collect(world, WORLD) : {}, player: collect(player, PLAYER) };
  },

  schema(save) {
    const tabs = [];
    if (Object.keys(save.world).length) tabs.push({ id: 'world', label: t('World', 'Мир'), fields: fields('world', WORLD, save.world) });
    if (Object.keys(save.player).length) tabs.push({ id: 'player', label: t('Player', 'Игрок'), fields: fields('player', PLAYER, save.player) });
    return { tabs };
  },

  serialize(save, original) {
    const source = single(original);
    const loaded = load(source.data);
    const before = serializeNbt(loaded.root);
    for (const s of WORLD) if (s.key in save.world) writeTag(nbtGet(loaded.world, s.key), s, save.world[s.key]!);
    for (const s of PLAYER) if (s.key in save.player) writeTag(nbtGet(loaded.player, s.key), s, save.player[s.key]!);
    const after = serializeNbt(loaded.root);
    if (after.length === before.length && after.every((b, i) => b === before[i])) return [{ name: source.name, data: source.data }];
    return [{ name: source.name, data: loaded.gzipped ? gzipCompress(after) : after }];
  },
});
