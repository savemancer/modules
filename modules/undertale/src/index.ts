import { defineModule, SaveFormatError, type SaveFile, t } from '@savemancer/sdk';

// file0 — текст по строке на значение (GameMaker ini-less save). Номера строк с 1:
// 1 имя, 2 LV, 3 макс. HP, 10 EXP, 11 золото, 12 убийства. Остальные ~540 строк не трогаем.
const LINE = { name: 1, lv: 2, hp: 3, exp: 10, gold: 11, kills: 12 } as const;
const MIN_LINES = 500;

export interface UndertaleSave {
  name: string;
  lv: number;
  exp: number;
  gold: number;
  kills: number;
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError(t('expected a single file0', 'ожидается один файл file0'));
  return file;
}

/** Строки с сохранением исходных переводов строк: [строка, разделитель, строка, разделитель, …] */
function split(data: Uint8Array): string[] {
  const text = new TextDecoder().decode(data);
  const parts = text.split(/(\r\n|\n)/);
  const lines = parts.filter((_, i) => i % 2 === 0);
  const int = (n: number) => /^-?\d+$/.test(lines[n - 1]?.trim() ?? '');
  if (lines.length < MIN_LINES || !int(LINE.lv) || !int(LINE.gold) || !int(LINE.exp)) throw new SaveFormatError(t('this does not look like an Undertale file0', 'не похоже на file0 Undertale'));
  return parts;
}

const at = (parts: string[], line: number) => parts[(line - 1) * 2]!;
const maxHp = (lv: number) => (lv >= 20 ? 99 : 16 + 4 * lv);

export default defineModule<UndertaleSave>({
  detect(files) {
    try {
      split(single(files).data);
      return true;
    } catch {
      return false;
    }
  },

  parse(files) {
    const parts = split(single(files).data);
    const n = (line: number) => Number(at(parts, line).trim());
    return { name: at(parts, LINE.name), lv: n(LINE.lv), exp: n(LINE.exp), gold: n(LINE.gold), kills: n(LINE.kills) };
  },

  schema() {
    return {
      tabs: [
        {
          id: 'stats',
          label: t('Character', 'Персонаж'),
          fields: [
            { kind: 'text', path: 'name', label: t('Name', 'Имя'), maxLength: 12 },
            { kind: 'number', path: 'lv', label: 'LV (LOVE)', min: 1, max: 20, hint: t('Max HP becomes 16 + 4 × LV (99 at LV 20)', 'Макс. HP станет 16 + 4 × LV (на LV 20 — 99)') },
            { kind: 'number', path: 'exp', label: 'EXP', min: 0, max: 99_999 },
            { kind: 'number', path: 'gold', label: t('Gold', 'Золото'), min: 0, max: 9999 },
            { kind: 'number', path: 'kills', label: t('Kills', 'Убийства'), min: 0, max: 9999, hint: t('Affects the route and ending — change with care', 'Влияет на концовку и маршрут — меняйте осознанно') },
          ],
        },
      ],
    };
  },

  serialize(save, original) {
    const source = single(original);
    const parts = split(source.data);
    const set = (line: number, value: string) => {
      if (at(parts, line).trim() !== value) parts[(line - 1) * 2] = value;
    };
    const oldLv = Number(at(parts, LINE.lv).trim());
    set(LINE.name, save.name);
    set(LINE.lv, String(save.lv));
    if (save.lv !== oldLv) set(LINE.hp, String(maxHp(save.lv)));
    set(LINE.exp, String(save.exp));
    set(LINE.gold, String(save.gold));
    set(LINE.kills, String(save.kills));
    const text = parts.join('');
    const data = new TextEncoder().encode(text);
    const same = data.length === source.data.length && data.every((b, i) => b === source.data[i]);
    return [{ name: source.name, data: same ? source.data : data }];
  },
});
