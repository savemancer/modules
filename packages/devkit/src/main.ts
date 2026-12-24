import { LOCALES, type EditorSchema, type Locale, type SaveFile } from '@savemancer/sdk';
import type { RequestBody, Response } from './protocol';
import { listManifests } from './registry';
import { renderEditor, setLocale, tr } from './render';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>('module');
const info = $('info');
const drop = $('drop');
const fileInput = $<HTMLInputElement>('file');
const status = $('status');
const editor = $('editor');
const localeSelect = $<HTMLSelectElement>('locale');
let opened: { schema: EditorSchema; data: unknown } | undefined;

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let nextId = 0;
const pending = new Map<number, (res: Response) => void>();
worker.onmessage = (e: MessageEvent<Response>) => pending.get(e.data.id)?.(e.data);

function call(req: RequestBody): Promise<Response> {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, (res) => {
      pending.delete(id);
      resolve(res);
    });
    worker.postMessage({ ...req, id });
  });
}

function setStatus(text: string, kind: 'ok' | 'error' | '' = '') {
  status.textContent = text;
  status.className = kind;
}

const manifests = listManifests();
function fillModules() {
  const current = select.value;
  select.replaceChildren(...manifests.map((m) => new Option(`${tr(m.game)} — v${m.version} (${m.status})`, m.id)));
  if (current) select.value = current;
}
fillModules();

// Переключатель языка: авторы модулей проверяют оба перевода
for (const l of LOCALES) localeSelect.append(new Option(l.toUpperCase(), l));
localeSelect.onchange = () => {
  setLocale(localeSelect.value as Locale);
  fillModules();
  showInfo(false);
  if (opened) renderOpened();
};

function showInfo(reset = true) {
  const m = manifests.find((x) => x.id === select.value);
  if (!m) return;
  const locations = Object.entries(m.saveLocations ?? {}).flatMap(([platform, paths]) => paths.map((p) => `${platform}: ${tr(p)}`));
  info.innerHTML = '';
  const files = m.files.map((f) => `${f.pattern}${f.description ? ` — ${tr(f.description)}` : ''}`).join(', ');
  info.append(Object.assign(document.createElement('p'), { textContent: `Files: ${files}` }));
  for (const loc of locations) info.append(Object.assign(document.createElement('code'), { textContent: loc }));
  fileInput.accept = m.files.map((f) => f.pattern.replace(/^\*/, '')).join(',');
  if (!reset) return;
  editor.replaceChildren();
  opened = undefined;
  setStatus('');
}
select.onchange = () => showInfo();
showInfo();

function renderOpened() {
  if (!opened) return;
  const { schema, data } = opened;
  renderEditor(editor, schema, data);
  const save = Object.assign(document.createElement('button'), { textContent: 'Save and download', className: 'primary' });
  save.onclick = () => download(data);
  editor.append(save);
}

async function open(list: FileList | null) {
  if (!list?.length) return;
  const files: SaveFile[] = await Promise.all([...list].map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
  const res = await call({ type: 'open', moduleId: select.value, files });
  if (!res.ok) return setStatus(tr(res.error), 'error');
  if (res.type !== 'opened') return;

  opened = { schema: res.schema, data: res.data };
  renderOpened();
  setStatus(`Opened: ${files.map((f) => f.name).join(', ')}`, 'ok');
}

async function download(data: unknown) {
  editor.querySelectorAll('.issue').forEach((n) => n.classList.remove('issue'));
  const res = await call({ type: 'save', data });
  if (!res.ok) return setStatus(tr(res.error), 'error');
  if (res.type !== 'saved') return;
  for (const issue of res.issues) editor.querySelector(`[data-path="${issue.path}"]`)?.classList.add('issue');
  const msgs = res.issues.map((i) => `${i.severity === 'error' ? '✖' : '⚠'} ${i.path}: ${tr(i.message)}`);
  if (!res.files.length) return setStatus(msgs.join('\n'), 'error');
  for (const f of res.files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([new Uint8Array(f.data)]));
    a.download = f.name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  setStatus([`Saved, bytes changed: ${res.changedBytes}`, ...msgs].join('\n'), 'ok');
}

fileInput.onchange = () => open(fileInput.files);
drop.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add('over');
};
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  open(e.dataTransfer?.files ?? null);
};
