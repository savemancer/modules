import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SaveFormatError, type SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod, { murmur3 } from '../src/index';

// Sample save shipped with Marc Robledo's editor (game v1.1/1.2)
const load = (): SaveFile => ({ name: 'progress.sav', data: new Uint8Array(readFileSync(new URL('../fixtures/progress.sav', import.meta.url))) });
const edit = (change: (save: ReturnType<typeof mod.parse>) => void) => {
  const original = load();
  const save = mod.parse([original]);
  change(save);
  const [out] = mod.serialize(save, [original]);
  return { original, out: out!, reparsed: mod.parse([out!]) };
};
const diff = (a: Uint8Array, b: Uint8Array) => a.reduce((n, byte, i) => n + (byte !== b[i] ? 1 : 0), 0);

describe('zelda-tears-of-the-kingdom', () => {
  it('hashes variable names like the game', () => {
    expect(murmur3('PlayerStatus.MaxLife')).toBe(0xfbe01da1);
    expect(murmur3('PlayerStatus.CurrentRupee')).toBe(0xa77921d7);
    expect(murmur3('Pouch.Weapon.ValidNum')).toBe(0xd7a3f6ba);
    expect(murmur3('AutoBuilder.Draft.Content.CameraAt')).toBe(0xef74dca7);
  });

  it('round-trips byte-for-byte', () => roundTrip(mod, [load()]));
  it('schema matches data', () => void checkSchema(mod, [load()]));

  it('detects the save and rejects other files', () => {
    expect(mod.detect?.([load()])).toBe(true);
    expect(mod.detect?.([{ name: 'progress.sav', data: new Uint8Array(2_307_656) }])).toBe(false);
    expect(mod.detect?.([{ name: 'caption.sav', data: new Uint8Array(4096) }])).toBe(false);
    expect(() => mod.parse([{ name: 'progress.sav', data: new Uint8Array(10) }])).toThrow(SaveFormatError);
  });

  it('reads known values', () => {
    const save = mod.parse([load()]);
    expect(save).toMatchObject({ rupees: 9142, hearts: 37, stamina: 2200, battery: 39000, ponyPoints: 40, weaponSlots: 20, bowSlots: 14, shieldSlots: 19 });
    expect(save.pouches.key.find((i) => i.id === 'Obj_KorokNuts')?.count).toBe(6);
    expect(save.pouches.devices[0]).toEqual({ slot: 0, id: 'SpObj_WindGenerator_Capsule_A_01', count: 99 });
    expect(save.pouches.materials.length).toBe(217);
  });

  it('writes stats and changes only their bytes', () => {
    const { original, out, reparsed } = edit((s) => {
      s.rupees = 999_999;
      s.hearts = 40;
      s.stamina = 3000;
      s.battery = 48_000;
      s.weaponSlots = 9;
    });
    expect(reparsed).toMatchObject({ rupees: 999_999, hearts: 40, stamina: 3000, battery: 48_000, weaponSlots: 9, bowSlots: 14 });
    expect(out.data.byteLength).toBe(original.data.byteLength);
    expect(diff(original.data, out.data)).toBeLessThanOrEqual(5 * 4);
  });

  it('writes item counts in place', () => {
    const { reparsed, original, out } = edit((s) => {
      s.pouches.key.find((i) => i.id === 'Obj_KorokNuts')!.count = 1000;
      s.pouches.materials[1]!.count = 999;
    });
    expect(reparsed.pouches.key.find((i) => i.id === 'Obj_KorokNuts')?.count).toBe(1000);
    expect(reparsed.pouches.materials[1]).toMatchObject({ id: 'BombFruit', count: 999 });
    expect(diff(original.data, out.data)).toBeLessThanOrEqual(2 * 4);
  });

  it('refuses a pouch that no longer matches the file', () => {
    const original = load();
    const save = mod.parse([original]);
    save.pouches.materials[0]!.id = 'Item_Fruit_A';
    expect(() => mod.serialize(save, [original])).toThrow(SaveFormatError);
  });
});
