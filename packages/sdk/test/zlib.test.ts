import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { adler32, gzipCompress, gzipDecompress, parseNbt, serializeNbt, nbtGet, xmlLeafChildren, applyTextEdits, zlibCompress, zlibDecompress } from '../src/index';

// Эталон — файлы, сжатые zlib/gzip из Python (C-библиотека zlib), см. test/fixtures
const dir = new URL('./fixtures/', import.meta.url);
const read = (f: string) => new Uint8Array(readFileSync(new URL(f, dir)));
const python = (code: string, input: Uint8Array) => new Uint8Array(execFileSync('python3', ['-I', '-c', code], { input }));

describe('zlib / gzip', () => {
  const zlibFiles = readdirSync(dir).filter((f) => f.endsWith('.zlib'));
  it.each(zlibFiles)('inflates reference %s', (f) => {
    expect(zlibDecompress(read(f))).toEqual(read(f.replace(/\.l\d\.zlib$/, '.bin')));
  });
  it.each(['text', 'noise', 'small', 'empty'])('gunzips reference %s.gz', (name) => {
    expect(gzipDecompress(read(`${name}.gz`))).toEqual(read(`${name}.bin`));
  });
  it.each(['text', 'noise', 'small', 'empty'])('Python decompresses our output for %s', (name) => {
    const data = read(`${name}.bin`);
    expect(python('import sys,zlib; sys.stdout.buffer.write(zlib.decompress(sys.stdin.buffer.read()))', zlibCompress(data))).toEqual(data);
    expect(python('import sys,gzip; sys.stdout.buffer.write(gzip.decompress(sys.stdin.buffer.read()))', gzipCompress(data))).toEqual(data);
  });
  it('adler32 matches Python', () => {
    const data = read('text.bin');
    const ref = Number(new TextDecoder().decode(python('import sys,zlib; print(zlib.adler32(sys.stdin.buffer.read()))', data)));
    expect(adler32(data)).toBe(ref);
  });
  it('detects corruption', () => {
    const bad = read('text.l6.zlib');
    bad[bad.length - 1] ^= 1;
    expect(() => zlibDecompress(bad)).toThrow(/checksum/);
  });
});

describe('NBT', () => {
  it('round-trips every tag type byte-for-byte', () => {
    // Собран вручную по спецификации NBT: compound "" { Data: { b, s, i, l, f, d, ba, str, list, ia, la } }
    const parts: number[] = [];
    const u16 = (n: number) => parts.push(n >> 8, n & 0xff);
    const i32 = (n: number) => parts.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    const name = (s: string) => { const b = new TextEncoder().encode(s); u16(b.length); parts.push(...b); };
    const head = (t: number, n: string) => { parts.push(t); name(n); };
    head(10, ''); head(10, 'Data');
    head(1, 'hardcore'); parts.push(1);
    head(2, 's'); u16(300);
    head(3, 'GameType'); i32(0);
    head(4, 'Time'); i32(0); i32(123456);
    head(5, 'Health'); parts.push(0x41, 0xa0, 0, 0); // 20.0f
    head(6, 'd'); parts.push(0x40, 0x09, 0x21, 0xfb, 0x54, 0x44, 0x2d, 0x18);
    head(7, 'ba'); i32(3); parts.push(1, 2, 3);
    head(8, 'LevelName'); name('Мир');
    head(9, 'list'); parts.push(3); i32(2); i32(7); i32(8);
    head(11, 'ia'); i32(1); i32(-5);
    head(12, 'la'); i32(1); i32(-1); i32(-1);
    parts.push(0, 0);
    const data = new Uint8Array(parts);
    const root = parseNbt(data);
    expect(serializeNbt(root)).toEqual(data);
    const d = nbtGet(root.tag, 'Data');
    expect(nbtGet(d, 'LevelName')).toMatchObject({ value: 'Мир' });
    expect(nbtGet(d, 'Health')).toMatchObject({ value: 20 });
    expect(nbtGet(d, 'Time')).toMatchObject({ value: 123456n });
  });
});

describe('xmlLeafChildren', () => {
  const xml = '<?xml version="1.0"?>\n<Root><a>1</a><inner><a>2</a></inner><b/><c>x</c></Root>';
  it('finds direct leaf children only', () => {
    const f = xmlLeafChildren(xml, ['Root'])!;
    expect([...f.keys()]).toEqual(['a', 'c']);
    expect(applyTextEdits(xml, [{ span: f.get('a')!, text: '99' }])).toBe(xml.replace('<a>1</a>', '<a>99</a>'));
    expect(xmlLeafChildren(xml, ['Other'])).toBeUndefined();
  });
});
