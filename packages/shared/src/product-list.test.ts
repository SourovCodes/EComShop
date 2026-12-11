import { describe, expect, it } from 'vitest';
import { PRODUCT_PAGE_MAX, productListQuerySchema } from './product-list.js';

describe('productListQuerySchema', () => {
  it('filters by a manufacturer id (lower case) or "none"', () => {
    const id = '0B6F3C1E-5A2D-4E8B-9C41-6D2F7A8E1B01';
    expect(
      productListQuerySchema.parse({ manufacturer: id }).manufacturer,
    ).toBe(id.toLowerCase());
    expect(
      productListQuerySchema.parse({ manufacturer: 'none' }).manufacturer,
    ).toBe('none');
    expect(
      productListQuerySchema.safeParse({ manufacturer: 'acme' }).success,
    ).toBe(false);
  });

  it('fills in defaults', () => {
    expect(productListQuerySchema.parse({})).toEqual({
      status: 'all',
      issue: 'none',
      sort: 'name',
      dir: 'asc',
      offset: 0,
      limit: 50,
    });
  });

  it('reads a query string', () => {
    expect(
      productListQuerySchema.parse({
        q: '  abel ',
        status: 'active',
        issue: 'low-stock',
        sort: 'b2b',
        dir: 'desc',
        offset: '100',
        limit: '20',
      }),
    ).toEqual({
      q: 'abel',
      status: 'active',
      issue: 'low-stock',
      sort: 'b2b',
      dir: 'desc',
      offset: 100,
      limit: 20,
    });
  });

  it('refuses unknown values and pages that are too large', () => {
    expect(productListQuerySchema.safeParse({ sort: 'price' }).success).toBe(
      false,
    );
    expect(productListQuerySchema.safeParse({ offset: '-1' }).success).toBe(
      false,
    );
    expect(
      productListQuerySchema.safeParse({ limit: PRODUCT_PAGE_MAX + 1 }).success,
    ).toBe(false);
  });
});
