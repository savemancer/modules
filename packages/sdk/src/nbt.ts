import { SaveFormatError } from './types';

/**
 * Named Binary Tag (Minecraft Java, big-endian). Строки хранятся сырыми байтами (modified UTF-8),
 * поэтому parse → serialize даёт исходные байты.
 */

export type NbtTag =
  | { type: 1; value: number } // Byte
  | { type: 2; value: number } // Short
  | { type: 3; value: number } // Int
  | { type: 4; value: bigint } // Long
  | { type: 5; value: number } // Float
  | { type: 6; value: number } // Double
  | { type: 7; value: Uint8Array } // ByteArray
  | { type: 8; value: string; raw: Uint8Array } // String
  | { type: 9; itemType: number; value: NbtTag[] } // List
  | { type: 10; value: [string, Uint8Array, NbtTag][] } // Compound: имя, сырое имя, тег
  | { type: 11; value: Int32Array } // IntArray
  | { type: 12; value: BigInt64Array }; // LongArray

export interface NbtRoot {
  name: Uint8Array;
  tag: Extract<NbtTag, { type: 10 }>;
}

class Fail extends Error {}

class Reader {
  private view: DataView;
  pos = 0;

  constructor(private readonly data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  private take(n: number): number {
    if (n < 0 || this.pos + n > this.data.byteLength) throw new Fail(`unexpected end at ${this.pos}`);
    const at = this.pos;
    this.pos += n;
    return at;
  }

  u8(): number { return this.view.getUint8(this.take(1)); }
  i8(): number { return this.view.getInt8(this.take(1)); }
  i16(): number { return this.view.getInt16(this.take(2)); }
  i32(): number { return this.view.getInt32(this.take(4)); }
  i64(): bigint { return this.view.getBigInt64(this.take(8)); }
  f32(): number { return this.view.getFloat32(this.take(4)); }
  f64(): number { return this.view.getFloat64(this.take(8)); }
  bytes(n: number): Uint8Array { const at = this.take(n); return this.data.slice(at, at + n); }
  rawString(): Uint8Array { return this.bytes(this.view.getUint16(this.take(2))); }

  count(): number {
    const n = this.i32();
    if (n < 0 || n > 1 << 26) throw new Fail(`bad length ${n}`);
    return n;
  }
}

const decoder = new TextDecoder();

function readPayload(r: Reader, type: number, depth: number): NbtTag {
  if (depth > 512) throw new Fail('nesting too deep');
  switch (type) {
    case 1: return { type, value: r.i8() };
    case 2: return { type, value: r.i16() };
    case 3: return { type, value: r.i32() };
    case 4: return { type, value: r.i64() };
    case 5: return { type, value: r.f32() };
    case 6: return { type, value: r.f64() };
    case 7: return { type, value: r.bytes(r.count()) };
    case 8: {
      const raw = r.rawString();
      return { type, raw, value: decoder.decode(raw) };
    }
    case 9: {
      const itemType = r.u8();
      const n = r.count();
      const value: NbtTag[] = [];
      for (let i = 0; i < n; i++) value.push(readPayload(r, itemType, depth + 1));
      return { type, itemType, value };
    }
    case 10: {
      const value: [string, Uint8Array, NbtTag][] = [];
      for (let t = r.u8(); t !== 0; t = r.u8()) {
        const raw = r.rawString();
        value.push([decoder.decode(raw), raw, readPayload(r, t, depth + 1)]);
      }
      return { type, value };
    }
    case 11: {
      const n = r.count();
      const value = new Int32Array(n);
      for (let i = 0; i < n; i++) value[i] = r.i32();
      return { type, value };
    }
    case 12: {
      const n = r.count();
      const value = new BigInt64Array(n);
      for (let i = 0; i < n; i++) value[i] = r.i64();
      return { type, value };
    }
    default:
      throw new Fail(`unknown tag type ${type}`);
  }
}

export function parseNbt(data: Uint8Array): NbtRoot {
  try {
    const r = new Reader(data);
    if (r.u8() !== 10) throw new Fail('root is not a compound');
    const name = r.rawString();
    const tag = readPayload(r, 10, 0) as NbtRoot['tag'];
    if (r.pos !== data.byteLength) throw new Fail('trailing bytes after root tag');
    return { name, tag };
  } catch (err) {
    if (err instanceof Fail || err instanceof RangeError) throw new SaveFormatError(`не удалось разобрать NBT: ${err.message}`);
    throw err;
  }
}

class Writer {
  private chunks: Uint8Array[] = [];
  length = 0;

  push(b: Uint8Array): void {
    this.chunks.push(b);
    this.length += b.byteLength;
  }

  num(size: number, set: (v: DataView) => void): void {
    const b = new Uint8Array(size);
    set(new DataView(b.buffer));
    this.push(b);
  }

  rawString(raw: Uint8Array): void {
    this.num(2, (v) => v.setUint16(0, raw.byteLength));
    this.push(raw);
  }

  result(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const c of this.chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    return out;
  }
}

const encoder = new TextEncoder();

function writePayload(w: Writer, tag: NbtTag): void {
  switch (tag.type) {
    case 1: return w.num(1, (v) => v.setInt8(0, tag.value));
    case 2: return w.num(2, (v) => v.setInt16(0, tag.value));
    case 3: return w.num(4, (v) => v.setInt32(0, tag.value));
    case 4: return w.num(8, (v) => v.setBigInt64(0, tag.value));
    case 5: return w.num(4, (v) => v.setFloat32(0, tag.value));
    case 6: return w.num(8, (v) => v.setFloat64(0, tag.value));
    case 7:
      w.num(4, (v) => v.setInt32(0, tag.value.byteLength));
      return w.push(tag.value);
    case 8:
      // Если строку меняли — кодируем заново, иначе пишем исходные байты
      return w.rawString(decoder.decode(tag.raw) === tag.value ? tag.raw : encoder.encode(tag.value));
    case 9:
      w.num(1, (v) => v.setUint8(0, tag.itemType));
      w.num(4, (v) => v.setInt32(0, tag.value.length));
      for (const item of tag.value) writePayload(w, item);
      return;
    case 10:
      for (const [, raw, child] of tag.value) {
        w.num(1, (v) => v.setUint8(0, child.type));
        w.rawString(raw);
        writePayload(w, child);
      }
      return w.num(1, (v) => v.setUint8(0, 0));
    case 11:
      w.num(4, (v) => v.setInt32(0, tag.value.length));
      for (const x of tag.value) w.num(4, (v) => v.setInt32(0, x));
      return;
    case 12:
      w.num(4, (v) => v.setInt32(0, tag.value.length));
      for (const x of tag.value) w.num(8, (v) => v.setBigInt64(0, x));
      return;
  }
}

export function serializeNbt(root: NbtRoot): Uint8Array {
  const w = new Writer();
  w.num(1, (v) => v.setUint8(0, 10));
  w.rawString(root.name);
  writePayload(w, root.tag);
  return w.result();
}

/** Дочерний тег составного по имени */
export function nbtGet(tag: NbtTag | undefined, name: string): NbtTag | undefined {
  return tag?.type === 10 ? tag.value.find(([n]) => n === name)?.[2] : undefined;
}
