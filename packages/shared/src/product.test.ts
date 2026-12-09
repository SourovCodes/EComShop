import { describe, expect, it } from 'vitest';
import { MAX_RAPPEN } from './constants.js';
import { productInputSchema, productSchema } from './product.js';

const SHOP = '8aed5139-84d9-4fdd-9f01-737b5aa75423';

const valid = {
  sku: 'NB-A5-DOT',
  name: 'A5 dotted notebook',
  prices: { b2c: 1290, b2b: 990, edu: 850 },
  stock: 240,
  shopIds: [SHOP],
};

describe('productInputSchema', () => {
  it('accepts a valid product and defaults the description to empty', () => {
    expect(productInputSchema.parse(valid)).toEqual({
      ...valid,
      description: '',
    });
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

  it('lower-cases shop ids before checking for duplicates', () => {
    expect(
      productInputSchema.safeParse({
        ...valid,
        shopIds: [` ${SHOP.toUpperCase()}`, SHOP],
      }).success,
    ).toBe(false);
    expect(
      productInputSchema.parse({
        ...valid,
        shopIds: [` ${SHOP.toUpperCase()} `],
      }).shopIds,
    ).toEqual([SHOP]);
  });

  it('refuses shop ids that are not UUIDs', () => {
    expect(
      productInputSchema.safeParse({ ...valid, shopIds: ['shop-home'] })
        .success,
    ).toBe(false);
  });

  it('allows no shops but not the same shop twice', () => {
    expect(
      productInputSchema.safeParse({ ...valid, shopIds: [] }).success,
    ).toBe(true);
    expect(
      productInputSchema.safeParse({ ...valid, shopIds: [SHOP, SHOP] }).success,
    ).toBe(false);
  });
});

describe('productSchema', () => {
  it('allows negative stock on a stored product (oversold)', () => {
    expect(
      productSchema.safeParse({
        ...valid,
        id: 'p1',
        stock: -2,
        archivedAt: null,
      }).success,
    ).toBe(true);
  });
});
