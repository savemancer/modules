/**
 * Публичный контракт между модулем игры и сайтом Savemancer.
 * Всё, что модуль возвращает, должно быть structured-clonable (plain data):
 * модуль выполняется в Web Worker, данные пересекают границу postMessage.
 */

export const SDK_VERSION = '0.1.0';

export type Platform = 'pc' | 'switch' | 'ps4' | 'ps5' | 'xbox' | 'mobile' | 'other';

/** Языки интерфейса сайта. Английский обязателен, остальные — по желанию. */
export type Locale = 'en' | 'ru';
export const LOCALES: readonly Locale[] = ['en', 'ru'];

/**
 * Текст для пользователя: одна строка (без перевода) или переводы `{ en, ru }`.
 * Сайт выбирает язык страницы; если перевода нет — английский.
 */
export type Text = string | ({ en: string } & Partial<Record<Locale, string>>);

/** Переведённая строка: t('Gold', 'Золото') */
export function t(en: string, ru: string): Text {
  return { en, ru };
}

export function resolveText(text: Text | undefined, locale: Locale): string {
  if (text === undefined) return '';
  if (typeof text === 'string') return text;
  return text[locale] ?? text.en;
}

/** Один файл сохранения. Некоторые игры хранят сейв в нескольких файлах. */
export interface SaveFile {
  name: string;
  data: Uint8Array;
}

/** Содержимое module.json — метаданные, которые сайт показывает до загрузки кода модуля. */
export interface ModuleManifest {
  /** kebab-case, совпадает с именем папки: "trails-in-the-sky-fc" */
  id: string;
  /** Отображаемое название игры */
  game: Text;
  /** semver модуля */
  version: string;
  /** Совместимая версия SDK (semver range) */
  sdk: string;
  authors: string[];
  status: 'experimental' | 'beta' | 'stable';
  platforms: Platform[];
  /** Какие файлы ожидает модуль (glob по имени файла) */
  files: { pattern: string; description?: Text; optional?: boolean }[];
  /** Подсказки пользователю, где искать сейв на каждой платформе */
  saveLocations?: Partial<Record<Platform, Text[]>>;
  /** Ссылки на исследования формата, если есть */
  references?: string[];
  /** Одно-два предложения о редакторе для страницы игры и поисковиков */
  description?: Text;
  /** Что можно изменить — короткие пункты для страницы игры: «Мира и сепиты», «Уровень и EXP персонажей» */
  features?: Text[];
}

/** Путь к значению внутри данных модуля: "party.0.hp" */
export type DataPath = string;

interface FieldBase {
  label: Text;
  hint?: Text;
  readonly?: boolean;
}

export interface NumberField extends FieldBase {
  kind: 'number';
  path: DataPath;
  min?: number;
  max?: number;
  /** По умолчанию true — большинство полей в сейвах целочисленные */
  integer?: boolean;
}

export interface TextField extends FieldBase {
  kind: 'text';
  path: DataPath;
  /** Максимальная длина в байтах после кодирования — модуль сам знает свою кодировку */
  maxLength?: number;
}

export interface ToggleField extends FieldBase {
  kind: 'toggle';
  path: DataPath;
}

export interface SelectField extends FieldBase {
  kind: 'select';
  path: DataPath;
  options: { value: number | string; label: Text }[];
}

export interface GroupField extends FieldBase {
  kind: 'group';
  fields: Field[];
  collapsed?: boolean;
}

/** Массив однотипных записей (персонажи, предметы). Пути в fields — относительно элемента. */
export interface ListField extends FieldBase {
  kind: 'list';
  path: DataPath;
  /** Шаблон заголовка элемента: "{name} (Lv {level})" */
  itemLabel: Text;
  fields: Field[];
}

export type Field = NumberField | TextField | ToggleField | SelectField | GroupField | ListField;

export interface EditorTab {
  id: string;
  label: Text;
  fields: Field[];
}

export interface EditorSchema {
  tabs: EditorTab[];
}

export interface ValidationIssue {
  path: DataPath;
  message: Text;
  severity: 'error' | 'warning';
}

/**
 * Модуль игры. Чистые функции: без сети, DOM, таймеров и глобального состояния.
 * T — модель данных сейва (plain object).
 */
export interface GameModule<T = unknown> {
  /** Быстрая проверка, что файлы — сейв этой игры (magic, размер). */
  detect?(files: SaveFile[]): boolean;
  /** Байты → модель. Бросает SaveFormatError, если формат не распознан. */
  parse(files: SaveFile[]): T;
  /** Описание UI редактора. Может зависеть от данных (например, число слотов). */
  schema(data: T): EditorSchema;
  /** Доп. проверки перед сохранением, сверх min/max из схемы. */
  validate?(data: T): ValidationIssue[];
  /**
   * Модель → байты. original — исходные файлы: рекомендуется патчить их копию,
   * чтобы сохранить неизвестные байты нетронутыми.
   */
  serialize(data: T, original: SaveFile[]): SaveFile[];
}

export class SaveFormatError extends Error {
  /** Сообщение для пользователя на всех языках; message — английская версия */
  readonly text: Text;

  constructor(message: Text) {
    super(resolveText(message, 'en'));
    this.text = message;
    this.name = 'SaveFormatError';
  }
}

export function defineModule<T>(module: GameModule<T>): GameModule<T> {
  return module;
}
