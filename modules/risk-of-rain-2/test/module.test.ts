import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod from '../src/index';

const load = (): SaveFile => ({ name: 'profile.xml', data: new Uint8Array(readFileSync(new URL('../fixtures/synthetic-profile.xml', import.meta.url))) });

describe('risk-of-rain-2', () => {
  it('reads coins', () => expect(mod.parse([load()])).toEqual({ name: 'Survivor', coins: 27 }));
  it('round-trips byte-for-byte', () => roundTrip(mod, [load()]));
  it('has a schema that matches the data', () => void checkSchema(mod, [load()]));
  it('changes only <coins>', () => {
    const original = load();
    const [out] = mod.serialize({ name: 'Survivor', coins: 9999 }, [original]);
    const before = new TextDecoder().decode(original.data);
    expect(new TextDecoder().decode(out!.data)).toBe(before.replace('<coins>27</coins>', '<coins>9999</coins>'));
  });
  it('supports the old <coin> tag', () => {
    const data = new TextEncoder().encode('<UserProfile><coin>5</coin></UserProfile>');
    expect(mod.parse([{ name: 'p.xml', data }]).coins).toBe(5);
  });
  it('rejects other XML', () => expect(mod.detect?.([{ name: 'x.xml', data: new TextEncoder().encode('<Other/>') }])).toBe(false));
});
