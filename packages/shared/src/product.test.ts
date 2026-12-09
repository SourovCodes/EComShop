import { describe, expect, it } from 'vitest';
import { MAX_RAPPEN } from './constants.js';
import { productInputSchema, productSchema } from './product.js';

const valid = {
  sku: 'NB-A5-DOT',
  name: 'A5 dotted notebook',
  shortDescription: '',
  longDescription: '',
  prices: { b2c: 1290, b2b: 990, edu: 850 },
  stock: 240,
  active: false,
};

describe('productInputSchema', () => {
  it('accepts a valid product with empty descriptions', () => {
    expect(productInputSchema.parse(valid)).toEqual(valid);
  });

  it.each(['shortDescription', 'longDescription', 'active'] as const)(
    'refuses a product without %s (saving replaces every field)',
    (key) => {
      const { [key]: _left, ...rest } = valid;
      expect(productInputSchema.safeParse(rest).success).toBe(false);
    },
  );

  it('limits the short description to 300 characters', () => {
    const at = (length: number) =>
      productInputSchema.safeParse({
        ...valid,
        shortDescription: 'x'.repeat(length),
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
