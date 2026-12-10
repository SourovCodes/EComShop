import { describe, expect, it } from 'vitest';
import { SHOP_PAGE_MAX, shopListQuerySchema } from './shop-list.js';

describe('shopListQuerySchema', () => {
  it('fills in defaults', () => {
    expect(shopListQuerySchema.parse({})).toEqual({
      type: 'all',
      offset: 0,
      limit: 50,
    });
  });

  it('reads a query string', () => {
    expect(
      shopListQuerySchema.parse({
        q: '  edu ',
        type: 'edu',
        offset: '50',
        limit: '10',
      }),
    ).toEqual({ q: 'edu', type: 'edu', offset: 50, limit: 10 });
  });

  it('refuses unknown types and pages that are too large', () => {
    expect(shopListQuerySchema.safeParse({ type: 'b2x' }).success).toBe(false);
    expect(shopListQuerySchema.safeParse({ offset: '-1' }).success).toBe(false);
    expect(
      shopListQuerySchema.safeParse({ limit: SHOP_PAGE_MAX + 1 }).success,
    ).toBe(false);
  });
});
