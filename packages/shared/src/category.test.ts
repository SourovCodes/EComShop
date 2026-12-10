import { describe, expect, it } from 'vitest';
import { categoryInputSchema, slugify } from './category.js';

describe('slugify', () => {
  it.each([
    ['Spiele & Bücher', 'spiele-buecher'],
    ['Größe: XL', 'groesse-xl'],
    ['  Éducation   précoce ', 'education-precoce'],
    ['Mathe 1–3', 'mathe-1-3'],
    ['ÄÖÜ', 'aeoeue'],
    ['Œuvres choisies', 'oeuvres-choisies'],
    ['Smørrebrød', 'smorrebrod'],
    ['Æble & Łódź', 'aeble-lodz'],
    ['Ångström', 'angstroem'],
    ['!!!', ''],
  ])('%s → %s', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it('keeps within the length limit without a trailing dash', () => {
    const slug = slugify(`${'a'.repeat(99)} b`);
    expect(slug.length).toBeLessThanOrEqual(100);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('categoryInputSchema', () => {
  const valid = {
    name: ' Geometrie ',
    slug: ' Geometrie-Sets ',
    parentId: null,
    active: true,
  };

  it('trims the name and lower-cases the slug', () => {
    expect(categoryInputSchema.parse(valid)).toMatchObject({
      name: 'Geometrie',
      slug: 'geometrie-sets',
    });
  });

  it.each(['', 'a--b', '-a', 'a-', 'ä', 'a b', 'a_b'])(
    'refuses the slug %j',
    (slug) => {
      expect(categoryInputSchema.safeParse({ ...valid, slug }).success).toBe(
        false,
      );
    },
  );

  it('needs a name and a UUID parent', () => {
    expect(
      categoryInputSchema.safeParse({ ...valid, name: '  ' }).success,
    ).toBe(false);
    expect(
      categoryInputSchema.safeParse({ ...valid, parentId: 'x' }).success,
    ).toBe(false);
  });
});
