import { getPath, joinPath } from './path';
import type { EditorSchema, Field, GameModule, SaveFile, Text } from './types';

/**
 * Хелперы для тестов модулей. Каждый модуль обязан проходить roundTrip:
 * parse → serialize без изменений должен давать байт-в-байт исходный файл.
 */

export function roundTrip<T>(module: GameModule<T>, files: SaveFile[]): void {
  const data = module.parse(files);
  const out = module.serialize(structuredClone(data), files);
  if (out.length !== files.length) throw new Error(`expected ${files.length} files, got ${out.length}`);
  files.forEach((file, i) => {
    const result = out[i]!;
    if (result.name !== file.name) throw new Error(`file name changed: ${file.name} → ${result.name}`);
    const diff = firstDiff(file.data, result.data);
    if (diff !== -1) throw new Error(`${file.name}: bytes differ at 0x${diff.toString(16)}`);
  });
}

/** Проверяет, что данные модуля переживают postMessage и что все пути схемы существуют. */
export function checkSchema<T>(module: GameModule<T>, files: SaveFile[]): EditorSchema {
  const data = structuredClone(module.parse(files));
  const schema = structuredClone(module.schema(data));
  for (const tab of schema.tabs) {
    checkText(tab.label, `tab ${tab.id}`);
    checkFields(tab.fields, data, '');
  }
  return schema;
}

/** Сайт двуязычный: русская строка без перевода — ошибка. Строки без кириллицы (названия, ID) допустимы. */
function checkText(text: Text | undefined, where: string): void {
  if (text === undefined) return;
  if (typeof text === 'string') {
    if (/[А-Яа-яЁё]/.test(text)) throw new Error(`untranslated text at ${where}: "${text}" — use t('English', 'Русский')`);
    return;
  }
  if (!text.en) throw new Error(`text without English at ${where}`);
}

function checkFields(fields: Field[], data: unknown, base: string): void {
  for (const field of fields) {
    const where = 'path' in field ? field.path : JSON.stringify(field.label);
    checkText(field.label, where);
    checkText(field.hint, where);
    if (field.kind === 'select') field.options.forEach((o) => checkText(o.label, `${where} option ${o.value}`));
    if (field.kind === 'list') checkText(field.itemLabel, where);
    if (field.kind === 'group') {
      checkFields(field.fields, data, base);
      continue;
    }
    const path = joinPath(base, field.path);
    const value = getPath(data, path);
    if (value === undefined) throw new Error(`schema path not found in data: ${path}`);
    if (field.kind === 'list') {
      if (!Array.isArray(value)) throw new Error(`list path is not an array: ${path}`);
      value.forEach((_, i) => checkFields(field.fields, data, joinPath(path, i)));
    }
  }
}

export function firstDiff(a: Uint8Array, b: Uint8Array): number {
  const len = Math.max(a.byteLength, b.byteLength);
  for (let i = 0; i < len; i++) if (a[i] !== b[i]) return i;
  return -1;
}
