// Собирает каждый модуль в один ESM-файл и пишет dist/registry.json,
// который закрытый сайт использует как каталог игр.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { build } from 'esbuild';
import { listModules } from './modules.mjs';

const OUT = 'dist';
rmSync(OUT, { recursive: true, force: true });

// Картинки и шрифт темы → dist/modules/<id>/theme/<имя>-<хэш>.<ext>; в каталоге пути заменяются на адреса CDN
function publishTheme(manifest, dir) {
  const theme = structuredClone(manifest.theme);
  const publish = (rel) => {
    const data = readFileSync(join(dir, rel));
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 10);
    const ext = extname(rel);
    const out = `modules/${manifest.id}/theme/${basename(rel, ext)}-${hash}${ext}`;
    mkdirSync(join(OUT, 'modules', manifest.id, 'theme'), { recursive: true });
    copyFileSync(join(dir, rel), join(OUT, out));
    return out;
  };
  for (const key of ['background', 'frame', 'texture', 'emblem']) if (theme.images?.[key]) theme.images[key] = publish(theme.images[key]);
  if (theme.fontFile) theme.fontFile = publish(theme.fontFile);
  return theme;
}

const sdkVersion = JSON.parse(readFileSync('packages/sdk/package.json', 'utf8')).version;
const entries = [];
// Учебные модули (example-*) не публикуются на сайт; для локальной разработки: INCLUDE_EXAMPLES=1
const includeExamples = process.env.INCLUDE_EXAMPLES === '1';

for (const { dir, manifest } of listModules()) {
  if (manifest.id.startsWith('example-') && !includeExamples) continue;
  mkdirSync(join(OUT, 'modules', manifest.id), { recursive: true });
  const result = await build({
    entryPoints: [join(dir, 'src', 'index.ts')],
    write: false,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
  });
  const code = result.outputFiles[0].contents;
  // CDN кэширует бандлы навсегда (immutable), поэтому хэш содержимого — в имени файла:
  // изменённый код всегда получает новый адрес, даже если версию модуля забыли поднять.
  const contentHash = createHash('sha256').update(code).digest('hex').slice(0, 10);
  const file = `modules/${manifest.id}/${manifest.version}-${contentHash}.js`;
  writeFileSync(join(OUT, file), code);
  const integrity = 'sha384-' + createHash('sha384').update(code).digest('base64');
  entries.push({ ...manifest, file, integrity, ...(manifest.theme ? { theme: publishTheme(manifest, dir) } : {}) });
}

writeFileSync(join(OUT, 'registry.json'), JSON.stringify({ sdk: sdkVersion, modules: entries }, null, 2));
console.log(`built ${entries.length} module(s) → ${OUT}/`);
