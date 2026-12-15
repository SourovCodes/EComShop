import { describe, expect, it } from 'vitest';
import { MAX_RAPPEN } from './constants.js';
import {
  htmlTextLength,
  productInputSchema,
  productSchema,
  productText,
  productTranslationInputSchema,
  translatedProductText,
  translationLocaleSchema,
} from './product.js';

const valid = {
  sku: 'NB-A5-DOT',
  name: { b2c: 'A5 dotted notebook', b2b: '', edu: '' },
  shortDescription: { b2c: '', b2b: '', edu: '' },
  longDescription: { b2c: '', b2b: '', edu: '' },
  prices: { b2c: 1290, b2b: 990, edu: 850 },
  stock: 240,
  active: false,
  categoryIds: [] as string[],
};

describe('productInputSchema', () => {
  it('takes category ids once each', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(
      productInputSchema.parse({ ...valid, categoryIds: [id] }).categoryIds,
    ).toEqual([id]);
    expect(
      productInputSchema.safeParse({ ...valid, categoryIds: [id, id] }).success,
    ).toBe(false);
    expect(
      productInputSchema.safeParse({ ...valid, categoryIds: ['nope'] }).success,
    ).toBe(false);
    // The same id in two spellings counts as one.
    expect(
      productInputSchema.safeParse({
        ...valid,
        categoryIds: [id, id.toUpperCase()],
      }).success,
    ).toBe(false);
    expect(
      productInputSchema.parse({ ...valid, categoryIds: [id.toUpperCase()] })
        .categoryIds,
    ).toEqual([id]);
  });

  it('accepts a valid product with only the B2C title', () => {
    expect(productInputSchema.parse(valid)).toEqual({
      ...valid,
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
    });
  });

  it('trims EAN and MPN, and takes quantities of at least 1', () => {
    const parsed = productInputSchema.parse({
      ...valid,
      ean: ' 4260397975336 ',
      mpn: ' AB12 ',
      minQuantity: 6,
      quantityStep: 6,
    });
    expect(parsed).toMatchObject({
      ean: '4260397975336',
      mpn: 'AB12',
      minQuantity: 6,
      quantityStep: 6,
    });
    for (const bad of [0, 1.5]) {
      expect(
        productInputSchema.safeParse({ ...valid, minQuantity: bad }).success,
      ).toBe(false);
    }
  });

  it('takes a manufacturer id in lower case, or null', () => {
    const id = '0B6F3C1E-5A2D-4E8B-9C41-6D2F7A8E1B01';
    expect(
      productInputSchema.parse({ ...valid, manufacturerId: id }).manufacturerId,
    ).toBe(id.toLowerCase());
    expect(
      productInputSchema.parse({ ...valid, manufacturerId: null })
        .manufacturerId,
    ).toBeNull();
    expect(
      productInputSchema.safeParse({ ...valid, manufacturerId: 'acme' })
        .success,
    ).toBe(false);
  });

  it.each([
    'shortDescription',
    'longDescription',
    'active',
    'categoryIds',
  ] as const)(
    'refuses a product without %s (saving replaces every field)',
    (key) => {
      const { [key]: _left, ...rest } = valid;
      expect(productInputSchema.safeParse(rest).success).toBe(false);
    },
  );

  it('needs a title in at least one version, any of them', () => {
    const named = (name: Record<string, string>) =>
      productInputSchema.safeParse({ ...valid, name });
    expect(named({ b2c: '', b2b: '', edu: 'Notebook' }).success).toBe(true);
    expect(named({ b2c: '', b2b: 'Notebook', edu: '' }).success).toBe(true);
    expect(named({ b2c: 'Notebook', b2b: '' }).success).toBe(false); // edu missing
    const none = named({ b2c: ' ', b2b: '', edu: '' });
    expect(none.success).toBe(false);
    // Reported on the B2C title, where the form shows it.
    expect(none.error?.issues[0]?.path).toEqual(['name', 'b2c']);
  });

  it('limits each short description to 1000 characters of text', () => {
    const at = (html: string) =>
      productInputSchema.safeParse({
        ...valid,
        shortDescription: { b2c: '', b2b: html, edu: '' },
      }).success;
    // Tags don't count, so formatting leaves the text limit alone.
    expect(at(`<p><strong>${'x'.repeat(1000)}</strong></p>`)).toBe(true);
    expect(at(`<p>${'x'.repeat(1001)}</p>`)).toBe(false);
    // An entity counts as the one character it shows.
    expect(at(`<p>${'&amp;'.repeat(900)}${'x'.repeat(100)}</p>`)).toBe(true);
    expect(at(`<p>${'&amp;'.repeat(900)}${'x'.repeat(101)}</p>`)).toBe(false);
    // The stored HTML has its own, larger cap.
    expect(at(`<p>${'<br>'.repeat(1300)}</p>`)).toBe(false);
  });

  it('trims the SKU and keeps its case (Kontor article numbers mix cases)', () => {
    expect(productInputSchema.parse({ ...valid, sku: ' abel-AB12 ' }).sku).toBe(
      'abel-AB12',
    );
  });

  it.each(['VDS_BEWC-F-BW', '-START_', 'DOUBLE--DASH', '123'])(
    'accepts the SKU %j',
    (sku) => {
      expect(productInputSchema.safeParse({ ...valid, sku }).success).toBe(
        true,
      );
    },
  );

  it.each(['', 'HAS SPACE', 'SLASH/1', 'DOT.1', 'ÄPFEL', '-', '__', '-_-'])(
    'rejects the SKU %j',
    (sku) => {
      expect(productInputSchema.safeParse({ ...valid, sku }).success).toBe(
        false,
      );
    },
  );

  it.each([12.9, -1, MAX_RAPPEN + 1])('rejects the price %j', (b2c) => {
    const result = productInputSchema.safeParse({
      ...valid,
      prices: { ...valid.prices, b2c },
    });
    expect(result.success).toBe(false);
  });

  it('allows a price to be unset (null), but not left out', () => {
    const priced = (prices: Record<string, number | null>) =>
      productInputSchema.safeParse({ ...valid, prices }).success;
    expect(priced({ b2c: null, b2b: null, edu: 850 })).toBe(true);
    expect(priced({ b2c: 1290, b2b: 990 })).toBe(false);
  });

  it('rejects negative or fractional stock', () => {
    expect(productInputSchema.safeParse({ ...valid, stock: -1 }).success).toBe(
      false,
    );
    expect(productInputSchema.safeParse({ ...valid, stock: 1.5 }).success).toBe(
      false,
    );
  });
});

describe('productSchema', () => {
  it('allows negative stock on a stored product (oversold)', () => {
    expect(
      productSchema.safeParse({
        ...valid,
        id: 'p1',
        stock: -2,
        inKontor: null,
        kontorUpdatedAt: null,
      }).success,
    ).toBe(true);
  });
});

describe('productText', () => {
  const product = {
    name: { b2c: 'Notebook', b2b: 'Notebook (pack of 10)', edu: '' },
    shortDescription: { b2c: 'Dotted', b2b: '', edu: 'For school' },
    longDescription: { b2c: '<p>Long</p>', b2b: '', edu: '' },
  };

  it('gives each shop type its own text', () => {
    expect(productText(product, 'b2b').name).toBe('Notebook (pack of 10)');
    expect(productText(product, 'edu').shortDescription).toBe('For school');
  });

  it('falls back to the B2C text first, field by field', () => {
    expect(productText(product, 'b2b')).toEqual({
      name: 'Notebook (pack of 10)',
      shortDescription: 'Dotted',
      longDescription: '<p>Long</p>',
    });
    expect(productText(product, 'edu').name).toBe('Notebook');
    expect(productText(product, 'b2c').name).toBe('Notebook');
  });

  it('falls back to B2B, then Edu, when B2C is empty', () => {
    const edu = {
      name: { b2c: '', b2b: '', edu: 'Rechenrahmen' },
      shortDescription: { b2c: '', b2b: '<p>B2B</p>', edu: '<p>Edu</p>' },
      longDescription: { b2c: '', b2b: '', edu: '' },
    };
    expect(productText(edu, 'b2c')).toEqual({
      name: 'Rechenrahmen',
      shortDescription: '<p>B2B</p>',
      longDescription: '',
    });
    expect(productText(edu, 'b2b').name).toBe('Rechenrahmen');
    expect(productText(edu, 'edu').shortDescription).toBe('<p>Edu</p>');
  });
});

describe('htmlTextLength', () => {
  it('counts the text, not the tags', () => {
    expect(htmlTextLength('<p>Hi <strong>you</strong></p>')).toBe(6);
    expect(htmlTextLength('<p>Tom &amp; Jerry&nbsp;&#x2013; &#169;</p>')).toBe(
      15,
    );
    expect(htmlTextLength('')).toBe(0);
    expect(htmlTextLength('a < b and c > d')).toBe(15);
  });
});

describe('translations', () => {
  const none = { b2c: '', b2b: '', edu: '' };
  const german = {
    name: { b2c: 'Würfel', b2b: '', edu: 'Würfel für Schulen' },
    shortDescription: { ...none, b2c: '<p>Sechs Seiten</p>' },
    longDescription: none,
  };

  it('takes fr, it and en, not German', () => {
    expect(translationLocaleSchema.safeParse('fr').success).toBe(true);
    expect(translationLocaleSchema.safeParse('de').success).toBe(false);
  });

  it('may leave every text empty, with the German limits', () => {
    const empty = { name: none, shortDescription: none, longDescription: none };
    expect(productTranslationInputSchema.parse(empty)).toEqual(empty);
    expect(
      productTranslationInputSchema.safeParse({
        ...empty,
        name: { ...none, b2c: 'x'.repeat(201) },
      }).success,
    ).toBe(false);
  });

  it('shows the translation, and German for each text it lacks', () => {
    const french = {
      name: { ...none, b2c: 'Dé' },
      shortDescription: none,
      longDescription: { ...none, edu: '<p>Pour écoles</p>' },
    };
    expect(translatedProductText(german, french, 'edu')).toEqual({
      // Another shop type's French title comes before the German one.
      name: 'Dé',
      shortDescription: '<p>Sechs Seiten</p>',
      longDescription: '<p>Pour écoles</p>',
    });
    expect(translatedProductText(german, null, 'edu')).toEqual(
      productText(german, 'edu'),
    );
  });
});
