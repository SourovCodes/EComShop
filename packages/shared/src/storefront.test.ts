import { describe, expect, it } from 'vitest';
import {
  STOREFRONT_PAGE_MAX,
  STOREFRONT_PAGE_SIZE,
  storefrontProductsQuerySchema,
  fitQuantity,
} from './storefront.js';

describe('storefrontProductsQuerySchema', () => {
  it('fills in the defaults', () => {
    expect(storefrontProductsQuerySchema.parse({})).toEqual({
      sort: 'name',
      offset: 0,
      limit: STOREFRONT_PAGE_SIZE,
    });
  });

  it('reads a query string', () => {
    expect(
      storefrontProductsQuerySchema.parse({
        q: '  heft ',
        category: '0B6F3C1E-5A2D-4E8B-9C41-6D2F7A8E1B01',
        inStock: 'true',
        sort: 'price-desc',
        offset: '48',
        limit: '12',
      }),
    ).toEqual({
      q: 'heft',
      category: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b01',
      inStock: true,
      sort: 'price-desc',
      offset: 48,
      limit: 12,
    });
  });

  it.each([
    { limit: STOREFRONT_PAGE_MAX + 1 },
    { limit: 0 },
    { offset: -1 },
    { sort: 'stock' },
    { category: 'mathe' },
    { inStock: 'yes' },
  ])('refuses %j', (query) => {
    expect(storefrontProductsQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('fitQuantity', () => {
  it('keeps to the minimum and the steps above it', () => {
    expect(fitQuantity(3, null, null)).toBe(3);
    expect(fitQuantity(0, null, null)).toBe(1);
    expect(fitQuantity(1, 5, null)).toBe(5);
    expect(fitQuantity(6, 5, 5)).toBe(10);
    expect(fitQuantity(7, null, 6)).toBe(7);
    expect(fitQuantity(8, 1, 6)).toBe(13);
    expect(fitQuantity(Number.NaN, 4, 2)).toBe(4);
  });

  it('never goes over the most a cart takes', () => {
    expect(fitQuantity(1_000_000, 1, 3)).toBe(10_000);
    expect(fitQuantity(1_000_000, 2, 3)).toBe(9998);
  });
});
