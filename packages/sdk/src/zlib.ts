import { crc32 } from './checksum';

/**
 * Распаковка DEFLATE (RFC 1951) и обёрток zlib (RFC 1950) / gzip (RFC 1952).
 * Запись — «stored»-блоками без сжатия: такой поток валиден для любого распаковщика,
 * файл просто получается больше. Для сейвов это приемлемо и исключает ошибки компрессора.
 */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Huffman {
  count: Uint16Array;
  symbol: Uint16Array;
}

function buildHuffman(lengths: ArrayLike<number>): Huffman {
  const count = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) count[lengths[i]!]!++;
  count[0] = 0;
  const offs = new Uint16Array(16);
  for (let len = 1; len < 15; len++) offs[len + 1] = offs[len]! + count[len]!;
  const symbol = new Uint16Array(lengths.length);
  for (let s = 0; s < lengths.length; s++) if (lengths[s]) symbol[offs[lengths[s]!]!++] = s;
  return { count, symbol };
}

class BitReader {
  pos = 0;
  private bitBuf = 0;
  private bitCnt = 0;

  constructor(private readonly data: Uint8Array) {}

  bits(n: number): number {
    while (this.bitCnt < n) {
      if (this.pos >= this.data.byteLength) throw new RangeError('unexpected end of deflate stream');
      this.bitBuf |= this.data[this.pos++]! << this.bitCnt;
      this.bitCnt += 8;
    }
    const v = this.bitBuf & ((1 << n) - 1);
    this.bitBuf >>>= n;
    this.bitCnt -= n;
    return v;
  }

  align(): void {
    this.bitBuf = 0;
    this.bitCnt = 0;
  }

  byte(): number {
    if (this.pos >= this.data.byteLength) throw new RangeError('unexpected end of deflate stream');
    return this.data[this.pos++]!;
  }

  decode(h: Huffman): number {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= this.bits(1);
      const count = h.count[len]!;
      if (code - count < first) return h.symbol[index + (code - first)]!;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new RangeError('bad huffman code');
  }
}

class Output {
  buf = new Uint8Array(1 << 16);
  length = 0;

  private ensure(extra: number): void {
    if (this.length + extra <= this.buf.byteLength) return;
    let size = this.buf.byteLength * 2;
    while (size < this.length + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }

  push(b: number): void {
    this.ensure(1);
    this.buf[this.length++] = b;
  }

  copy(dist: number, len: number): void {
    if (dist > this.length) throw new RangeError('deflate distance too far back');
    this.ensure(len);
    for (let i = 0; i < len; i++) this.buf[this.length] = this.buf[this.length++ - dist]!;
  }

  result(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

let fixed: { lit: Huffman; dist: Huffman } | undefined;

function fixedTables(): { lit: Huffman; dist: Huffman } {
  if (!fixed) {
    const lit = new Uint8Array(288);
    lit.fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288);
    fixed = { lit: buildHuffman(lit), dist: buildHuffman(new Uint8Array(30).fill(5)) };
  }
  return fixed;
}

function inflateBlock(r: BitReader, out: Output, lit: Huffman, dist: Huffman): void {
  for (;;) {
    const sym = r.decode(lit);
    if (sym < 256) out.push(sym);
    else if (sym === 256) return;
    else {
      const li = sym - 257;
      if (li >= 29) throw new RangeError('bad length symbol');
      const len = LEN_BASE[li]! + r.bits(LEN_EXTRA[li]!);
      const di = r.decode(dist);
      if (di >= 30) throw new RangeError('bad distance symbol');
      out.copy(DIST_BASE[di]! + r.bits(DIST_EXTRA[di]!), len);
    }
  }
}

function dynamicTables(r: BitReader): { lit: Huffman; dist: Huffman } {
  const nlen = r.bits(5) + 257;
  const ndist = r.bits(5) + 1;
  const ncode = r.bits(4) + 4;
  const clLengths = new Uint8Array(19);
  for (let i = 0; i < ncode; i++) clLengths[CL_ORDER[i]!] = r.bits(3);
  const cl = buildHuffman(clLengths);
  const lengths = new Uint8Array(nlen + ndist);
  for (let i = 0; i < nlen + ndist; ) {
    const sym = r.decode(cl);
    if (sym < 16) lengths[i++] = sym;
    else {
      let repeat: number;
      let value = 0;
      if (sym === 16) {
        if (i === 0) throw new RangeError('repeat with no previous length');
        value = lengths[i - 1]!;
        repeat = 3 + r.bits(2);
      } else if (sym === 17) repeat = 3 + r.bits(3);
      else repeat = 11 + r.bits(7);
      if (i + repeat > nlen + ndist) throw new RangeError('too many code lengths');
      lengths.fill(value, i, i + repeat);
      i += repeat;
    }
  }
  return { lit: buildHuffman(lengths.subarray(0, nlen)), dist: buildHuffman(lengths.subarray(nlen)) };
}

/** Сырой DEFLATE → байты. Возвращает и позицию конца потока (для чтения трейлера обёртки). */
export function inflateRaw(data: Uint8Array): { data: Uint8Array; end: number } {
  const r = new BitReader(data);
  const out = new Output();
  for (let last = 0; !last; ) {
    last = r.bits(1);
    const type = r.bits(2);
    if (type === 0) {
      r.align();
      const len = r.byte() | (r.byte() << 8);
      const nlen = r.byte() | (r.byte() << 8);
      if ((len ^ 0xffff) !== nlen) throw new RangeError('stored block length mismatch');
      for (let i = 0; i < len; i++) out.push(r.byte());
    } else if (type === 1) {
      const t = fixedTables();
      inflateBlock(r, out, t.lit, t.dist);
    } else if (type === 2) {
      const t = dynamicTables(r);
      inflateBlock(r, out, t.lit, t.dist);
    } else throw new RangeError('bad deflate block type');
  }
  return { data: out.result(), end: r.pos };
}

/** DEFLATE «stored»-блоками (без сжатия) */
export function deflateRawStored(data: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(data.byteLength / 0xffff));
  const out = new Uint8Array(data.byteLength + blocks * 5);
  let at = 0;
  for (let b = 0; b < blocks; b++) {
    const chunk = data.subarray(b * 0xffff, (b + 1) * 0xffff);
    out[at++] = b === blocks - 1 ? 1 : 0;
    out[at++] = chunk.byteLength & 0xff;
    out[at++] = chunk.byteLength >> 8;
    out[at++] = ~chunk.byteLength & 0xff;
    out[at++] = (~chunk.byteLength >> 8) & 0xff;
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

export function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.byteLength; ) {
    const end = Math.min(i + 5552, data.byteLength);
    for (; i < end; i++) {
      a += data[i]!;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

export function isZlib(data: Uint8Array): boolean {
  return data.byteLength >= 6 && (data[0]! & 0x0f) === 8 && ((data[0]! << 8) | data[1]!) % 31 === 0;
}

export function zlibDecompress(data: Uint8Array): Uint8Array {
  if (!isZlib(data)) throw new RangeError('not a zlib stream');
  if (data[1]! & 0x20) throw new RangeError('zlib preset dictionary is not supported');
  const { data: out, end } = inflateRaw(data.subarray(2));
  const at = 2 + end;
  if (at + 4 <= data.byteLength) {
    const stored = ((data[at]! << 24) | (data[at + 1]! << 16) | (data[at + 2]! << 8) | data[at + 3]!) >>> 0;
    if (stored !== adler32(out)) throw new RangeError('zlib checksum mismatch');
  }
  return out;
}

export function zlibCompress(data: Uint8Array): Uint8Array {
  const body = deflateRawStored(data);
  const out = new Uint8Array(body.byteLength + 6);
  out[0] = 0x78;
  out[1] = 0x01;
  out.set(body, 2);
  new DataView(out.buffer).setUint32(out.byteLength - 4, adler32(data), false);
  return out;
}

export function isGzip(data: Uint8Array): boolean {
  return data.byteLength >= 18 && data[0] === 0x1f && data[1] === 0x8b && data[2] === 8;
}

export function gzipDecompress(data: Uint8Array): Uint8Array {
  if (!isGzip(data)) throw new RangeError('not a gzip stream');
  const flags = data[3]!;
  let at = 10;
  if (flags & 4) at += 2 + (data[at]! | (data[at + 1]! << 8));
  if (flags & 8) while (data[at++] !== 0);
  if (flags & 16) while (data[at++] !== 0);
  if (flags & 2) at += 2;
  const { data: out, end } = inflateRaw(data.subarray(at));
  const t = at + end;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (t + 8 <= data.byteLength && view.getUint32(t, true) !== crc32(out)) throw new RangeError('gzip checksum mismatch');
  return out;
}

export function gzipCompress(data: Uint8Array): Uint8Array {
  const body = deflateRawStored(data);
  const out = new Uint8Array(10 + body.byteLength + 8);
  out.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
  out.set(body, 10);
  const view = new DataView(out.buffer);
  view.setUint32(out.byteLength - 8, crc32(data), true);
  view.setUint32(out.byteLength - 4, data.byteLength >>> 0, true);
  return out;
}
