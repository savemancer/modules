import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import type { SaveFile } from '@savemancer/sdk';
import { checkSchema, roundTrip } from '@savemancer/sdk/testing';
import mod from '../src/index';

const load = (): SaveFile => ({ name: 'file1.rmmzsave', data: new Uint8Array(readFileSync(new URL('../fixtures/synthetic-file1.rmmzsave', import.meta.url))) });
/** Как игра читает файл: UTF-8 → «бинарная строка» → inflate. Независимо, через Python zlib. */
const gameView = (data: Uint8Array) =>
  JSON.parse(execFileSync('python3', ['-I', '-c', 'import sys,zlib; t=sys.stdin.buffer.read().decode("utf-8"); sys.stdout.write(zlib.decompress(bytes(map(ord,t))).decode("utf-8"))'], { input: data, encoding: 'utf8' }));

describe('rpg-maker-mz', () => {
  it('reads party, actors and inventory', () => {
    const save = mod.parse([load()]);
    expect(save.gold).toBe(250);
    expect(save.actors.map((a) => `${a.name} L${a.level} exp${a.exp}`)).toEqual(['Рид L5 exp520', 'Priscilla L4 exp350']);
    expect(save.inventory.map((i) => `${i.kind}#${i.id}=${i.count}`)).toEqual(['_items#7=3', '_items#8=1', '_weapons#1=1']);
  });

  it('round-trips byte-for-byte', () => roundTrip(mod, [load()]));
  it('has a schema that matches the data', () => void checkSchema(mod, [load()]));

  it('writes a file the game format reader accepts', () => {
    const original = load();
    const save = mod.parse([original]);
    save.gold = 999_999;
    save.inventory[0]!.count = 0; // убрать предмет 7
    save.add = { kind: '_armors', id: 5, count: 2 };
    save.actors[1]!.params[0] = 500;
    save.actors[0]!.name = 'Рид Великий';
    const [out] = mod.serialize(save, [original]);
    const game = gameView(out!.data);
    expect(game.party._gold).toBe(999_999);
    expect(game.party._items).toEqual({ '8': 1 });
    expect(game.party._armors).toEqual({ '5': 2 });
    expect(game.actors._data[2]._paramPlus[0]).toBe(500);
    expect(game.actors._data[1]._name).toBe('Рид Великий');
    expect(game.actors._data[1]['@']).toBe('Game_Actor'); // служебные поля JsonEx на месте
  });

  it('rejects other files', () => {
    expect(mod.detect?.([{ name: 'config.rmmzsave', data: new TextEncoder().encode('{"alwaysDash":true}') }])).toBe(false);
  });
});
