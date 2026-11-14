import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod from '../src/index';

const load = (): SaveFile => ({ name: 'file0', data: new Uint8Array(readFileSync(new URL('../fixtures/synthetic-file0', import.meta.url))) });
const lines = (d: Uint8Array) => new TextDecoder().decode(d).split('\r\n');

describe('undertale', () => {
  it('reads values', () => expect(mod.parse([load()])).toEqual({ name: 'Frisk', lv: 7, exp: 320, gold: 1250, kills: 12 }));
  it('round-trips byte-for-byte', () => roundTrip(mod, [load()]));
  it('has a schema that matches the data', () => void checkSchema(mod, [load()]));

  it('edits lines, recalculates max HP and keeps CRLF', () => {
    const original = load();
    const save = mod.parse([original]);
    save.lv = 20;
    save.gold = 9999;
    const [out] = mod.serialize(save, [original]);
    const before = lines(original.data);
    const after = lines(out!.data);
    expect(after.length).toBe(before.length);
    expect([after[1], after[2], after[10]]).toEqual(['20', '99', '9999']);
    expect(after.filter((l, i) => l !== before[i])).toHaveLength(3);
  });

  it('rejects other files', () => expect(mod.detect?.([{ name: 'x', data: new TextEncoder().encode('a\nb\nc') }])).toBe(false));
});
