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
  /** Оформление страницы игры и редактора на сайте. Только палитра и пара настроек — произвольного CSS нет. */
  theme?: ModuleTheme;
}

/**
 * Тема страницы игры. Цвета — `#rrggbb`. scripts/validate.mjs проверяет контраст:
 * text и muted к background и surface — не ниже 4.5 и 3, accent к background — не ниже 3.
 */
export interface ModuleTheme {
  /** Тёмная или светлая палитра; тема заменяет палитру сайта целиком, независимо от настроек системы */
  scheme: 'dark' | 'light';
  /** Фон страницы */
  background: string;
  /** Карточки и панели */
  surface: string;
  text: string;
  /** Второстепенный текст */
  muted: string;
  /** Кнопки, ссылки, активные вкладки */
  accent: string;
  /** Второй цвет градиентов и отметка изменённых полей; по умолчанию accent */
  accent2?: string;
  /** Цвет текста на кнопках (на accent); по умолчанию белый или почти чёрный — что контрастнее */
  onAccent?: string;
  /** Шрифт заголовков: sans — фирменный шрифт сайта, serif — системный с засечками, mono — моноширинный */
  font?: 'sans' | 'serif' | 'mono';
  /** Скругление карточек, px: 0–24 (по умолчанию 16) */
  radius?: number;
  /**
   * Палитра панелей (карточки и группы полей редактора), если они отличаются от страницы:
   * например, светлый пергамент с тёмным текстом на тёмной странице.
   */
  panel?: ThemePanel;
  /** Полоса-заголовок у карточек («Где найти сейв»): цвет фона; цвет текста подбирается сам */
  titleBar?: string;
  /**
   * Картинки темы — пути внутри папки модуля, только в `theme/`: "theme/background.webp".
   * Сборка копирует их на CDN с хэшем в имени и заменяет пути на адреса CDN.
   * Форматы: svg, png, webp, jpg, avif. Не используйте арт и логотипы из игры — только своё или свободное.
   */
  images?: ThemeImages;
  /** Шрифт заголовков из папки модуля (theme/*.woff2|woff|ttf) — только со свободной лицензией (OFL), файл лицензии рядом */
  fontFile?: string;
}

export interface ThemePanel {
  surface: string;
  text: string;
  muted: string;
  /** Кнопки и ссылки внутри панелей; по умолчанию accent темы */
  accent?: string;
}

export interface ThemeImages {
  /** Фон страницы, растягивается на весь экран (cover) */
  background?: string;
  /** Рамка панелей — 9-slice картинка для CSS border-image */
  frame?: string;
  /** Срез рамки в пикселях картинки (по умолчанию 32) */
  frameSlice?: number;
  /** Толщина рамки на странице, px (по умолчанию 16) */
  frameWidth?: number;
  /** Текстура поверх цвета панелей (повторяется плиткой) — например, пергамент */
  texture?: string;
  /** Эмблема-украшение в зоне загрузки файла */
  emblem?: string;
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
