import { applyTextEdits, defineModule, SaveFormatError, xmlLeafChildren, type SaveFile } from '@savemancer/sdk';

// UserProfiles/<GUID>.xml — XML, корень <UserProfile>. Лунные монеты — <coins> (в старых версиях встречается <coin>).
const COIN_TAGS = ['coins', 'coin'];

export interface Ror2Save {
  name: string;
  coins: number;
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError('ожидается один файл профиля *.xml');
  return file;
}

function load(data: Uint8Array) {
  const text = new TextDecoder().decode(data);
  const fields = xmlLeafChildren(text, ['UserProfile']);
  const tag = fields && COIN_TAGS.find((t) => fields.has(t));
  if (!fields || !tag) throw new SaveFormatError('не похоже на профиль Risk of Rain 2 (нет <UserProfile> с <coins>)');
  return { text, fields, coins: fields.get(tag)! };
}

export default defineModule<Ror2Save>({
  detect(files) {
    try {
      load(single(files).data);
      return true;
    } catch {
      return false;
    }
  },

  parse(files) {
    const { text, fields, coins } = load(single(files).data);
    const name = fields.get('name');
    return { name: name ? text.slice(name.start, name.end) : '', coins: Number(text.slice(coins.start, coins.end)) };
  },

  schema(save) {
    return {
      tabs: [
        {
          id: 'profile',
          label: save.name ? `Профиль: ${save.name}` : 'Профиль',
          fields: [{ kind: 'number', path: 'coins', label: 'Лунные монеты', min: 0, max: 2_147_483_647, hint: 'Закройте игру; если Steam Cloud вернёт старое значение — выберите локальные файлы' }],
        },
      ],
    };
  },

  serialize(save, original) {
    const source = single(original);
    const { text, coins } = load(source.data);
    const value = String(save.coins);
    if (text.slice(coins.start, coins.end) === value) return [{ name: source.name, data: source.data }];
    return [{ name: source.name, data: new TextEncoder().encode(applyTextEdits(text, [{ span: coins, text: value }])) }];
  },
});
