import { applyTextEdits, defineModule, SaveFormatError, xmlLeafChildren, type SaveFile, t } from '@savemancer/sdk';

// UserProfiles/<GUID>.xml — XML, корень <UserProfile>. Лунные монеты — <coins> (в старых версиях встречается <coin>).
const COIN_TAGS = ['coins', 'coin'];

export interface Ror2Save {
  name: string;
  coins: number;
}

function single(files: SaveFile[]): SaveFile {
  const file = files[0];
  if (files.length !== 1 || !file) throw new SaveFormatError(t('expected a single profile *.xml file', 'ожидается один файл профиля *.xml'));
  return file;
}

function load(data: Uint8Array) {
  const text = new TextDecoder().decode(data);
  const fields = xmlLeafChildren(text, ['UserProfile']);
  const tag = fields && COIN_TAGS.find((t) => fields.has(t));
  if (!fields || !tag) throw new SaveFormatError(t('this does not look like a Risk of Rain 2 profile (no <UserProfile> with <coins>)', 'не похоже на профиль Risk of Rain 2 (нет <UserProfile> с <coins>)'));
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
          label: save.name ? t(`Profile: ${save.name}`, `Профиль: ${save.name}`) : t('Profile', 'Профиль'),
          fields: [{ kind: 'number', path: 'coins', label: t('Lunar Coins', 'Лунные монеты'), min: 0, max: 2_147_483_647, hint: t('Close the game; if Steam Cloud restores the old value, choose the local files', 'Закройте игру; если Steam Cloud вернёт старое значение — выберите локальные файлы') }],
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
