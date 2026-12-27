import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SaveFormatError, type SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod from '../src/index';
import { EXP_TABLE, GROWTH } from '../src/data';

const FIXTURES = ['prologue.sav', 'prologue-rested.sav', 'prologue-items.sav'];
const load = (name: string): SaveFile => ({ name, data: new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url))) });
const slotIds = (data: Uint8Array): string[] => {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const ids: string[] = [];
  for (let i = 0; i < 2048; i++) {
    const id = view.getUint16(0x22ecc + i * 4, true);
    if (id) ids.push(`i${id}`);
  }
  return ids;
};
const edit = (name: string, change: (save: ReturnType<typeof mod.parse>) => void) => {
  const original = load(name);
  const save = mod.parse([original]);
  change(save);
  const [out] = mod.serialize(save, [original]);
  return { original, out: out!, reparsed: mod.parse([out!]) };
};

describe('trails-in-the-sky-sc', () => {
  it.each(FIXTURES)('round-trips %s byte-for-byte', (name) => roundTrip(mod, [load(name)]));
  it.each(FIXTURES)('schema matches data for %s', (name) => void checkSchema(mod, [load(name)]));

  it('detects real saves and rejects other files', () => {
    for (const name of FIXTURES) expect(mod.detect?.([load(name)])).toBe(true);
    expect(mod.detect?.([{ name: 'x.sav', data: new Uint8Array(177184) }])).toBe(false);
    expect(mod.detect?.([{ name: 'x.sav', data: new Uint8Array(212160) }])).toBe(false); // FC size
    expect(() => mod.parse([{ name: 'x.sav', data: new Uint8Array(1000) }])).toThrow(SaveFormatError);
  });

  it('reads known values', () => {
    const save = mod.parse([load('prologue.sav')]);
    expect(save.mira).toBe(1000);
    expect(save.sepith).toEqual({ earth: 13, water: 27, fire: 0, wind: 8, time: 8, space: 8, mirage: 13 });
    expect(save.chars.map((c) => c.level)).toEqual([40, 40, 35, 40, 35, 35, 35, 40, 35, 40, 35, 35, 35, 35, 35, 35]);
    expect(save.chars.filter((c) => c.inParty).map((c) => c.name)).toEqual(['Estelle', 'Anelace']);
    const estelle = save.chars[0]!;
    expect([estelle.hpMax, estelle.hp, estelle.epMax, estelle.ep, estelle.cp, estelle.exp, estelle.cpMax]).toEqual([2422, 1876, 90, 40, 145, 16072, 200]);
    expect(save.unknownItems).toEqual([]);
  });

  it('cached stats match the game growth table for unequipped characters', () => {
    const save = mod.parse([load('prologue-rested.sav')]);
    const kevin = save.chars[8]!;
    expect(kevin.exp).toBe(EXP_TABLE[35]);
    expect([kevin.hpMax, kevin.str, kevin.def, kevin.ats, kevin.adf, kevin.dex, kevin.agl, kevin.mov, kevin.spd]).toEqual(GROWTH[8]![35]);
  });

  it('writes money, sepith and hp and touches nothing else', () => {
    const { original, out, reparsed } = edit('prologue.sav', (s) => {
      s.mira = 999_999;
      s.sepith.mirage = 9999;
      s.chars[9]!.hp = 2469;
    });
    expect(reparsed.mira).toBe(999_999);
    expect(reparsed.sepith.mirage).toBe(9999);
    expect(reparsed.chars[9]!.hp).toBe(2469);
    let changed = 0;
    for (let i = 0; i < out.data.length; i++) if (out.data[i] !== original.data[i]) changed++;
    expect(changed).toBeLessThanOrEqual(4 + 4 + 4);
  });

  it('recalculates exp, hp and stats on level change, keeping equipment bonuses', () => {
    const before = mod.parse([load('prologue.sav')]).chars[0]!; // Estelle L40, HP max 2422 with base 2352
    const { reparsed } = edit('prologue.sav', (s) => void (s.chars[0]!.level = 60));
    const c = reparsed.chars[0]!;
    const base40 = GROWTH[0]![40]!;
    const base60 = GROWTH[0]![60]!;
    expect(c.level).toBe(60);
    expect(c.exp).toBe(EXP_TABLE[60]);
    expect(c.hpMax).toBe(base60[0]! + (before.hpMax - base40[0]!));
    expect(c.str).toBe(base60[1]! + (before.str - base40[1]!));
    expect(c.hp).toBe(c.hpMax);
  });

  it('keeps values the user changed manually during a level change', () => {
    const { reparsed } = edit('prologue.sav', (s) => {
      s.chars[0]!.level = 60;
      s.chars[0]!.str = 123;
      s.chars[0]!.exp = 20000;
    });
    expect(reparsed.chars[0]!.str).toBe(123);
    expect(reparsed.chars[0]!.exp).toBe(20000);
  });

  it('removes and adds items, keeping the order of existing ones', () => {
    const [removed, ...kept] = slotIds(load('prologue-items.sav').data);
    const { out } = edit('prologue-items.sav', (s) => {
      s.inventory[removed!] = 0;
      s.inventory.i9 = 1; // Break Rod — a new item
    });
    expect(slotIds(out.data)).toEqual([...kept, 'i9']);
  });

  it('warns when hp exceeds max', () => {
    const save = mod.parse([load('prologue.sav')]);
    save.chars[0]!.hp = 9999;
    expect(mod.validate?.(save)).toEqual([expect.objectContaining({ path: 'chars.0.hp', severity: 'warning' })]);
  });
});
