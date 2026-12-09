import { describe, expect, it } from 'vitest';
import { MAX_RAPPEN } from './constants.js';
import { productInputSchema, productSchema, productText } from './product.js';

const valid = {
  sku: 'NB-A5-DOT',
  name: { b2c: 'A5 dotted notebook', b2b: '', edu: '' },
  shortDescription: { b2c: '', b2b: '', edu: '' },
  longDescription: { b2c: '', b2b: '', edu: '' },
  prices: { b2c: 1290, b2b: 990, edu: 850 },
  stock: 240,
  active: false,
};

describe('productInputSchema', () => {
  it('accepts a valid product with only the B2C title', () => {
    expect(productInputSchema.parse(valid)).toEqual(valid);
  });

  it.each(['shortDescription', 'longDescription', 'active'] as const)(
    'refuses a product without %s (saving replaces every field)',
    (key) => {
      const { [key]: _left, ...rest } = valid;
      expect(productInputSchema.safeParse(rest).success).toBe(false);
    },
  );

  it('needs the B2C title, not the B2B or Edu one', () => {
    const named = (name: Record<string, string>) =>
      productInputSchema.safeParse({ ...valid, name }).success;
    expect(named({ b2c: ' ', b2b: 'Notebook', edu: 'Notebook' })).toBe(false);
    expect(named({ b2c: 'Notebook', b2b: '', edu: '' })).toBe(true);
    expect(named({ b2c: 'Notebook', b2b: '' })).toBe(false); // edu missing
  });

  it('limits each short description to 300 characters', () => {
    const at = (length: number) =>
      productInputSchema.safeParse({
        ...valid,
        shortDescription: { b2c: '', b2b: 'x'.repeat(length), edu: '' },
      }).success;
    expect(at(300)).toBe(true);
    expect(at(301)).toBe(false);
  });

  it('trims and upper-cases the SKU', () => {
    expect(productInputSchema.parse({ ...valid, sku: ' nb-a5-dot ' }).sku).toBe(
      'NB-A5-DOT',
    );
  });

  it.each(['', '-START', 'END-', 'DOUBLE--DASH', 'HAS SPACE', 'UNDER_SCORE'])(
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

  it('needs all three prices', () => {
    const result = productInputSchema.safeParse({
      ...valid,
      prices: { b2c: 1290, b2b: 990 },
    });
    expect(result.success).toBe(false);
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

  it('falls back to the B2C text, field by field', () => {
    expect(productText(product, 'b2b')).toEqual({
      name: 'Notebook (pack of 10)',
      shortDescription: 'Dotted',
      longDescription: '<p>Long</p>',
    });
    expect(productText(product, 'edu').name).toBe('Notebook');
    expect(productText(product, 'b2c').name).toBe('Notebook');
  });
});
