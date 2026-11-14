import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { gzipDecompress, type SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod from '../src/index';

const load = (f = 'synthetic-level.dat'): SaveFile => ({ name: 'level.dat', data: new Uint8Array(readFileSync(new URL(`../fixtures/${f}`, import.meta.url))) });

describe('minecraft-java', () => {
  it('reads world and player', () => {
    const save = mod.parse([load()]);
    expect(save.world).toEqual({ LevelName: 'Новый мир', GameType: 0, Difficulty: 2, allowCommands: false, hardcore: false, DayTime: 6000, raining: true, thundering: false });
    expect(save.player).toEqual({ playerGameType: 0, XpLevel: 3, Health: 20, foodLevel: 17, foodSaturationLevel: 5 });
  });

  it.each(['synthetic-level.dat', 'synthetic-level-uncompressed.dat'])('round-trips %s', (f) => roundTrip(mod, [load(f)]));
  it('has a schema that matches the data', () => void checkSchema(mod, [load()]));

  it('edits values; Python gunzips the result and sees only those changes', () => {
    const original = load();
    const save = mod.parse([original]);
    save.world.GameType = 1;
    save.world.allowCommands = true;
    save.world.LevelName = 'Creative';
    save.player.XpLevel = 30;
    const [out] = mod.serialize(save, [original]);
    const viaPython = new Uint8Array(execFileSync('python3', ['-I', '-c', 'import sys,gzip; sys.stdout.buffer.write(gzip.decompress(sys.stdin.buffer.read()))'], { input: out!.data }));
    expect(viaPython).toEqual(gzipDecompress(out!.data));
    const reparsed = mod.parse([out!]);
    expect(reparsed.world).toMatchObject({ GameType: 1, allowCommands: true, LevelName: 'Creative', Difficulty: 2 });
    expect(reparsed.player).toMatchObject({ XpLevel: 30, foodLevel: 17 });
  });

  it('keeps uncompressed files uncompressed', () => {
    const original = load('synthetic-level-uncompressed.dat');
    const save = mod.parse([original]);
    save.world.DayTime = 13000;
    const [out] = mod.serialize(save, [original]);
    expect(out!.data[0]).toBe(10);
    expect(mod.parse([out!]).world.DayTime).toBe(13000);
  });
});
