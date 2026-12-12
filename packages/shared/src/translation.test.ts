import { describe, expect, it } from 'vitest';
import {
  categoryTranslationInputSchema,
  productTranslationInputSchema,
  translationTodoQuerySchema,
} from './translation.js';

const empty = { b2c: '', b2b: '', edu: '' };

describe('productTranslationInputSchema', () => {
  it('takes texts with any version empty, trimmed', () => {
    expect(
      productTranslationInputSchema.parse({
        name: { ...empty, b2c: '  Compas  ' },
        shortDescription: empty,
        longDescription: { ...empty, edu: '<p>Pour l’école</p>' },
      }),
    ).toEqual({
      name: { ...empty, b2c: 'Compas' },
      shortDescription: empty,
      longDescription: { ...empty, edu: '<p>Pour l’école</p>' },
    });
  });

  it('refuses a missing field and a title that is too long', () => {
    const fails = (input: object) =>
      !productTranslationInputSchema.safeParse(input).success;
    expect(fails({ name: empty, shortDescription: empty })).toBe(true);
    expect(
      fails({
        name: { ...empty, b2b: 'x'.repeat(301) },
        shortDescription: empty,
        longDescription: empty,
      }),
    ).toBe(true);
  });

  it('takes a short description longer than the product form allows', () => {
    // Kontor's own run past the form's 1000 characters of text.
    const long = `<p>${'x'.repeat(3000)}</p>`;
    expect(
      productTranslationInputSchema.safeParse({
        name: empty,
        shortDescription: { ...empty, b2c: long },
        longDescription: empty,
      }).success,
    ).toBe(true);
  });
});

describe('categoryTranslationInputSchema', () => {
  it('takes any of the languages, the rest empty', () => {
    expect(categoryTranslationInputSchema.parse({ fr: ' Jeux ' })).toEqual({
      fr: 'Jeux',
      it: '',
      en: '',
    });
  });
});

describe('translationTodoQuerySchema', () => {
  it('needs one of the translation languages', () => {
    expect(translationTodoQuerySchema.parse({ language: 'it' })).toEqual({
      language: 'it',
      offset: 0,
      limit: 50,
    });
    expect(translationTodoQuerySchema.safeParse({}).success).toBe(false);
    expect(
      translationTodoQuerySchema.safeParse({ language: 'de' }).success,
    ).toBe(false);
  });
});
