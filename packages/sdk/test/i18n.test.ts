import { describe, expect, it } from 'vitest';
import { defineModule, resolveText, SaveFormatError, t } from '../src/index';
import { checkSchema } from '../src/testing';

describe('translations', () => {
  it('resolves texts with English fallback', () => {
    expect(resolveText('Gold', 'ru')).toBe('Gold');
    expect(resolveText(t('Gold', 'Золото'), 'ru')).toBe('Золото');
    expect(resolveText(t('Gold', 'Золото'), 'en')).toBe('Gold');
    expect(resolveText({ en: 'Gold' }, 'ru')).toBe('Gold');
  });

  it('keeps both languages in SaveFormatError', () => {
    const err = new SaveFormatError(t('bad file', 'плохой файл'));
    expect(err.message).toBe('bad file');
    expect(structuredClone(err.text)).toEqual({ en: 'bad file', ru: 'плохой файл' });
  });

  it('checkSchema rejects Russian text without a translation', () => {
    const files = [{ name: 'x', data: new Uint8Array(1) }];
    const make = (label: string | ReturnType<typeof t>) =>
      defineModule<{ gold: number }>({ parse: () => ({ gold: 1 }), schema: () => ({ tabs: [{ id: 'a', label: 'Tab', fields: [{ kind: 'number', path: 'gold', label }] }] }), serialize: (_, o) => o });
    expect(() => checkSchema(make('Золото'), files)).toThrow(/untranslated/);
    expect(() => checkSchema(make(t('Gold', 'Золото')), files)).not.toThrow();
    expect(() => checkSchema(make('HP'), files)).not.toThrow();
  });
});
