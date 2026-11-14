import { applyTextEdits, defineModule, SaveFormatError, xmlLeafChildren, type Field, type SaveFile } from '@savemancer/sdk';

// *.celeste — XML (XmlSerializer, корень <SaveData>). Правим текст прямых потомков корня.
const NUMBERS = [
  { key: 'UnlockedAreas', label: 'Открыто глав', max: 10, hint: '0 — только пролог; 7 — до Вершины; 10 — все, включая Farewell (если есть DLC-контент)' },
  { key: 'TotalDeaths', label: 'Смерти', max: 9_999_999 },
  { key: 'TotalJumps', label: 'Прыжки', max: 99_999_999 },
  { key: 'TotalWallJumps', label: 'Прыжки от стен', max: 99_999_999 },
  { key: 'TotalDashes', label: 'Рывки', max: 99_999_999 },
];
const FLAGS = [
  { key: 'CheatMode', label: 'Режим читов', hint: 'Открывает выбор любой главы' },
  { key: 'AssistMode', label: 'Assist Mode' },
  { key: 'VariantMode', label: 'Variant Mode' },
];

export interface CelesteSave {
  numbers: Record<string, number>;
  flags: Record<string, boolean>;
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError('ожидается один файл *.celeste');
  return file;
}

function load(data: Uint8Array) {
  const text = new TextDecoder().decode(data);
  const fields = /<SaveData[\s>]/.test(text.slice(0, 1000)) ? xmlLeafChildren(text, ['SaveData']) : undefined;
  if (!fields) throw new SaveFormatError(text.includes('<Settings') ? 'это settings.celeste — нужен слот 0/1/2.celeste' : 'не похоже на сохранение Celeste');
  return { text, fields };
}

export default defineModule<CelesteSave>({
  detect(files) {
    try {
      load(single(files).data);
      return true;
    } catch {
      return false;
    }
  },

  parse(files) {
    const { text, fields } = load(single(files).data);
    const raw = (k: string) => (fields.has(k) ? text.slice(fields.get(k)!.start, fields.get(k)!.end).trim() : undefined);
    const numbers: Record<string, number> = {};
    for (const n of NUMBERS) if (/^\d+$/.test(raw(n.key) ?? '')) numbers[n.key] = Number(raw(n.key));
    const flags: Record<string, boolean> = {};
    for (const f of FLAGS) if (raw(f.key) === 'true' || raw(f.key) === 'false') flags[f.key] = raw(f.key) === 'true';
    return { numbers, flags };
  },

  schema(save) {
    return {
      tabs: [
        {
          id: 'save',
          label: 'Сохранение',
          fields: [
            ...FLAGS.filter((f) => f.key in save.flags).map((f): Field => ({ kind: 'toggle', path: `flags.${f.key}`, label: f.label, hint: f.hint })),
            ...NUMBERS.filter((n) => n.key in save.numbers).map((n): Field => ({ kind: 'number', path: `numbers.${n.key}`, label: n.label, min: 0, max: n.max, hint: n.hint })),
          ],
        },
      ],
    };
  },

  serialize(save, original) {
    const source = single(original);
    const { text, fields } = load(source.data);
    const edits = [
      ...Object.entries(save.numbers).map(([k, v]) => ({ k, v: String(v) })),
      ...Object.entries(save.flags).map(([k, v]) => ({ k, v: String(v) })),
    ].flatMap(({ k, v }) => {
      const span = fields.get(k);
      return span && text.slice(span.start, span.end) !== v ? [{ span, text: v }] : [];
    });
    return [{ name: source.name, data: edits.length ? new TextEncoder().encode(applyTextEdits(text, edits)) : source.data }];
  },
});
