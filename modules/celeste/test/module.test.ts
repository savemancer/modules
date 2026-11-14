import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod from '../src/index';

const load = (): SaveFile => ({ name: '0.celeste', data: new Uint8Array(readFileSync(new URL('../fixtures/synthetic-0.celeste', import.meta.url))) });
const text = (d: Uint8Array) => new TextDecoder().decode(d);

describe('celeste', () => {
  it('reads root fields only', () => {
    const save = mod.parse([load()]);
    expect(save.numbers).toEqual({ UnlockedAreas: 3, TotalDeaths: 812, TotalJumps: 5120, TotalWallJumps: 930, TotalDashes: 2048 });
    expect(save.flags).toEqual({ CheatMode: false, AssistMode: false, VariantMode: false });
  });
  it('round-trips byte-for-byte', () => roundTrip(mod, [load()]));
  it('has a schema that matches the data', () => void checkSchema(mod, [load()]));
  it('edits root values and leaves per-area stats alone', () => {
    const original = load();
    const save = mod.parse([original]);
    save.flags.CheatMode = true;
    save.numbers.TotalDeaths = 0;
    const [out] = mod.serialize(save, [original]);
    expect(text(out!.data)).toBe(text(original.data).replace('<CheatMode>false', '<CheatMode>true').replace('<TotalDeaths>812', '<TotalDeaths>0'));
    expect(text(out!.data)).toContain('<AreaStats ID="0"><TotalDeaths>3</TotalDeaths>');
  });
});
