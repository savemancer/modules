// Статические проверки модулей. Первая линия защиты — финальная всё равно ревью мейнтейнера
// и песочница (Web Worker без сети) на сайте.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { listModules } from './modules.mjs';

const PLATFORMS = ['pc', 'switch', 'ps4', 'ps5', 'xbox', 'mobile', 'other'];
const STATUSES = ['experimental', 'beta', 'stable'];
const SEMVER = /^\d+\.\d+\.\d+(-[\w.]+)?$/;

// Модуль — чистая функция над байтами. Сеть, DOM, хранилища и динамический код запрещены.
const FORBIDDEN = [
  [/\bfetch\s*\(/, 'fetch'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bimportScripts\b/, 'importScripts'],
  [/\beval\s*\(/, 'eval'],
  [/\bnew\s+Function\b/, 'new Function'],
  [/\bimport\s*\(/, 'dynamic import'],
  [/\b(localStorage|sessionStorage|indexedDB|caches)\b/, 'storage APIs'],
  [/\b(document|window|globalThis|self|navigator|postMessage)\b/, 'global/DOM access'],
  [/\b(setTimeout|setInterval|queueMicrotask)\b/, 'timers'],
];
const IMPORT = /\bfrom\s+['"]([^'"]+)['"]|\bimport\s+['"]([^'"]+)['"]/g;

const LOCALES = ['en', 'ru'];
// Текст: строка или переводы { en, ru }; английский обязателен
const isText = (v, max = Infinity) =>
  (typeof v === 'string' && v.length > 0 && v.length <= max) ||
  (v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v.en === 'string' && v.en.length > 0 &&
    Object.entries(v).every(([k, x]) => LOCALES.includes(k) && typeof x === 'string' && x.length <= max));
const hasCyrillicOnly = (v) => typeof v === 'string' && /[А-Яа-яЁё]/.test(v);

// Тема страницы игры (module.json → theme): только цвета #rrggbb и пара настроек, контраст проверяется
const HEX = /^#[0-9a-f]{6}$/i;
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const THEME_KEYS = ['scheme', 'background', 'surface', 'text', 'muted', 'accent', 'accent2', 'onAccent', 'font', 'radius', 'panel', 'titleBar', 'images', 'fontFile'];
const IMAGE_KEYS = ['background', 'frame', 'frameSlice', 'frameWidth', 'texture', 'emblem'];
const IMAGE_EXT = /\.(svg|png|webp|jpe?g|avif)$/i;
const FONT_EXT = /\.(woff2?|ttf)$/i;
const MAX_ASSET = { background: 1024 * 1024, fontFile: 512 * 1024, default: 256 * 1024 };
// SVG открывается и напрямую с CDN — никаких скриптов, обработчиков и внешних ресурсов
const SVG_FORBIDDEN = [/<script/i, /\son\w+\s*=/i, /javascript:/i, /<foreignObject/i, /(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/)/i, /@import/i, /url\(\s*["']?\s*(?:https?:|\/\/)/i];
const textOn = (bg) => (contrast('#ffffff', bg) >= contrast('#111111', bg) ? '#ffffff' : '#111111');

// Настоящий формат по первым байтам: PNG с расширением .svg браузер не покажет
function sniff(b) {
  const ascii = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b[0] === 0x89 && ascii(1, 3) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(4, 4) === 'ftyp' && /avi[fs]/.test(ascii(8, 4))) return 'avif';
  if (ascii(0, 4) === 'wOF2') return 'woff2';
  if (ascii(0, 4) === 'wOFF') return 'woff';
  if ([0x00010000, 0x74727565, 0x4f54544f].includes(b.readUInt32BE(0))) return 'ttf';
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/.test(b.subarray(0, 4096).toString('utf8'))) return 'svg';
  return undefined;
}

function themeAssetErrors(dir, key, rel, ext) {
  if (typeof rel !== 'string' || !/^theme\/[A-Za-z0-9._-]+$/.test(rel) || !ext.test(rel)) return [`theme ${key}: expected "theme/<file>" with an allowed extension`];
  const file = join(dir, rel);
  if (!existsSync(file)) return [`theme ${key}: ${rel} not found`];
  const kind = sniff(readFileSync(file));
  const extKind = rel.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
  if (kind !== extKind) return [`theme ${key}: ${rel} is actually ${kind ?? 'an unknown format'} — rename or convert it (for photos: cwebp -q 82 in.png -o out.webp)`];
  const size = statSync(file).size;
  const max = MAX_ASSET[key] ?? MAX_ASSET.default;
  if (size > max) return [`theme ${key}: ${rel} is ${Math.round(size / 1024)} KB, limit ${max / 1024} KB`];
  if (/\.svg$/i.test(rel)) {
    const svg = readFileSync(file, 'utf8');
    const bad = SVG_FORBIDDEN.find((re) => re.test(svg));
    if (bad) return [`theme ${key}: ${rel} contains forbidden SVG content (${bad})`];
  }
  if (key === 'fontFile' && !readdirSync(join(dir, 'theme')).some((f) => /^(OFL|LICENSE)/i.test(f))) return ['theme fontFile: put the font license (OFL.txt) next to the font'];
  return [];
}

function themeErrors(t, dir) {
  if (t === null || typeof t !== 'object' || Array.isArray(t)) return ['theme must be an object'];
  const errs = [];
  for (const k of Object.keys(t)) if (!THEME_KEYS.includes(k)) errs.push(`theme.${k} is not supported`);
  if (!['dark', 'light'].includes(t.scheme)) errs.push('theme.scheme must be "dark" or "light"');
  for (const k of ['background', 'surface', 'text', 'muted', 'accent']) if (!HEX.test(t[k] ?? '')) errs.push(`theme.${k} must be #rrggbb`);
  for (const k of ['accent2', 'onAccent']) if (t[k] !== undefined && !HEX.test(t[k])) errs.push(`theme.${k} must be #rrggbb`);
  if (t.font !== undefined && !['sans', 'serif', 'mono'].includes(t.font)) errs.push('theme.font must be sans, serif or mono');
  if (t.radius !== undefined && !(Number.isInteger(t.radius) && t.radius >= 0 && t.radius <= 24)) errs.push('theme.radius must be an integer 0–24');
  if (t.titleBar !== undefined && !HEX.test(t.titleBar)) errs.push('theme.titleBar must be #rrggbb');
  if (t.panel !== undefined) {
    const p = t.panel;
    if (p === null || typeof p !== 'object') errs.push('theme.panel must be an object');
    else {
      for (const k of Object.keys(p)) if (!['surface', 'text', 'muted', 'accent'].includes(k)) errs.push(`theme.panel.${k} is not supported`);
      for (const k of ['surface', 'text', 'muted']) if (!HEX.test(p[k] ?? '')) errs.push(`theme.panel.${k} must be #rrggbb`);
      if (p.accent !== undefined && !HEX.test(p.accent)) errs.push('theme.panel.accent must be #rrggbb');
    }
  }
  if (t.images !== undefined) {
    if (t.images === null || typeof t.images !== 'object') errs.push('theme.images must be an object');
    else {
      for (const k of Object.keys(t.images)) if (!IMAGE_KEYS.includes(k)) errs.push(`theme.images.${k} is not supported`);
      for (const k of ['background', 'frame', 'texture', 'emblem']) if (t.images[k] !== undefined) errs.push(...themeAssetErrors(dir, k, t.images[k], IMAGE_EXT));
      for (const [k, lo, hi] of [['frameSlice', 1, 256], ['frameWidth', 1, 64]]) {
        const v = t.images[k];
        if (v !== undefined && !(Number.isInteger(v) && v >= lo && v <= hi)) errs.push(`theme.images.${k} must be an integer ${lo}–${hi}`);
      }
    }
  }
  if (t.fontFile !== undefined) errs.push(...themeAssetErrors(dir, 'fontFile', t.fontFile, FONT_EXT));
  if (errs.length) return errs;
  const need = (a, b, min, what) => {
    const c = contrast(t[a] ?? a, t[b] ?? b);
    if (c < min) errs.push(`theme: contrast of ${what} is ${c.toFixed(2)}, needs ${min}`);
  };
  need('text', 'background', 4.5, 'text on background');
  need('text', 'surface', 4.5, 'text on surface');
  need('muted', 'background', 3, 'muted on background');
  need('muted', 'surface', 3, 'muted on surface');
  need('accent', 'background', 3, 'accent on background');
  // Как сайт выбирает цвет текста на кнопках, если onAccent не задан
  const onAccent = t.onAccent ?? (contrast('#ffffff', t.accent) >= contrast('#111111', t.accent) ? '#ffffff' : '#111111');
  need(onAccent, 'accent', 4.5, 'button text on accent');
  if (t.titleBar) need(textOn(t.titleBar), t.titleBar, 4.5, 'title bar text');
  if (t.panel) {
    const p = t.panel;
    need(p.text, p.surface, 4.5, 'panel text');
    need(p.muted, p.surface, 3, 'panel muted text');
    const pa = p.accent ?? t.accent;
    need(pa, p.surface, 3, 'panel accent');
    need(textOn(pa), pa, 4.5, 'button text on panel accent');
  }
  return errs;
}

const errors = [];
const fail = (folder, msg) => errors.push(`modules/${folder}: ${msg}`);

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|js|mjs)$/.test(entry) ? [path] : [];
  });
}

function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const modules = listModules();
for (const { folder, dir, manifest: m } of modules) {
  if (!m) {
    fail(folder, 'module.json missing');
    continue;
  }
  if (m.id !== folder) fail(folder, `id "${m.id}" must match folder name`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.id ?? '')) fail(folder, 'id must be kebab-case');
  if (!isText(m.game)) fail(folder, 'game is required (string or { en, ru })');
  if (!SEMVER.test(m.version ?? '')) fail(folder, 'version must be semver');
  if (typeof m.sdk !== 'string') fail(folder, 'sdk range is required');
  if (!Array.isArray(m.authors) || m.authors.length === 0) fail(folder, 'authors must be a non-empty array');
  if (!STATUSES.includes(m.status)) fail(folder, `status must be one of ${STATUSES.join(', ')}`);
  if (!Array.isArray(m.platforms) || m.platforms.some((p) => !PLATFORMS.includes(p))) fail(folder, `platforms must be from ${PLATFORMS.join(', ')}`);
  if (!Array.isArray(m.files) || m.files.length === 0) fail(folder, 'files must list at least one pattern');
  if (m.description !== undefined && !isText(m.description, 300)) fail(folder, 'description must be text up to 300 chars');
  if (m.features !== undefined && (!Array.isArray(m.features) || m.features.some((f) => !isText(f, 120)))) {
    fail(folder, 'features must be an array of texts up to 120 chars');
  }
  for (const f of m.files ?? []) if (f.description !== undefined && !isText(f.description)) fail(folder, `files[${f.pattern}].description must be text`);
  for (const paths of Object.values(m.saveLocations ?? {})) {
    if (!Array.isArray(paths) || paths.some((x) => !isText(x))) fail(folder, 'saveLocations values must be arrays of texts');
  }
  // Сайт двуязычный: русский без английского увидят все англоязычные посетители
  const texts = [m.game, m.description, ...(m.features ?? []), ...(m.files ?? []).map((f) => f.description), ...Object.values(m.saveLocations ?? {}).flat()];
  if (texts.some(hasCyrillicOnly)) fail(folder, 'user-facing text in Russian only — use { "en": "...", "ru": "..." }');
  if (m.theme !== undefined) for (const e of themeErrors(m.theme, dir)) fail(folder, e);

  if (!existsSync(join(dir, 'README.md'))) fail(folder, 'README.md missing');
  if (!existsSync(join(dir, 'src', 'index.ts'))) {
    fail(folder, 'src/index.ts missing');
    continue;
  }
  const testDir = join(dir, 'test');
  if (!existsSync(testDir) || !sourceFiles(testDir).some((f) => f.endsWith('.test.ts'))) fail(folder, 'at least one test/*.test.ts is required');

  for (const file of sourceFiles(join(dir, 'src'))) {
    const code = stripComments(readFileSync(file, 'utf8'));
    for (const [re, name] of FORBIDDEN) if (re.test(code)) fail(folder, `${file}: forbidden API (${name})`);
    for (const match of code.matchAll(IMPORT)) {
      const spec = match[1] ?? match[2];
      if (spec !== '@savemancer/sdk' && !spec.startsWith('./') && !spec.startsWith('../')) {
        fail(folder, `${file}: import "${spec}" not allowed (only @savemancer/sdk and relative)`);
      }
    }
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`validated ${modules.length} module(s)`);
