import type { ProductTranslation } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import {
  changedLocales,
  fieldErrors,
  isEmptyTranslation,
} from './translation-edits';

const none = { b2c: '', b2b: '', edu: '' };
const empty: ProductTranslation = {
  name: none,
  shortDescription: none,
  longDescription: none,
};
const saved = {
  fr: { ...empty, name: { ...none, b2c: 'Dé' } },
  it: empty,
  en: empty,
};

describe('translation edits', () => {
  it('knows a language with nothing filled in', () => {
    expect(isEmptyTranslation(empty)).toBe(true);
    expect(isEmptyTranslation(saved.fr)).toBe(false);
    expect(
      isEmptyTranslation({ ...empty, longDescription: { ...none, edu: 'x' } }),
    ).toBe(false);
  });

  it('lists only the languages typed into, and not when typed back', () => {
    expect(changedLocales(saved, {})).toEqual([]);
    expect(changedLocales(saved, { fr: saved.fr, it: empty })).toEqual([]);
    expect(
      changedLocales(saved, {
        fr: { ...saved.fr, name: { ...none, b2c: 'Dé à jouer' } },
        en: { ...empty, shortDescription: { ...none, b2b: '<p>Die</p>' } },
      }),
    ).toEqual(['fr', 'en']);
  });

  it('finds the texts the API would refuse', () => {
    expect(fieldErrors(saved.fr)).toEqual({
      name: {},
      shortDescription: {},
      longDescription: {},
    });
    const errors = fieldErrors({
      ...empty,
      name: { ...none, edu: 'x'.repeat(201) },
      shortDescription: { ...none, b2c: `<p>${'x'.repeat(1001)}</p>` },
    });
    expect(errors.name).toEqual({ edu: 'Up to 200 characters' });
    expect(errors.shortDescription.b2c).toBe('Up to 1000 characters');
    expect(errors.longDescription).toEqual({});
  });
});
