import { describe, expect, it } from 'vitest';
import {
  STOREFRONT_PAGE_MAX,
  storefrontProductsQuerySchema,
} from './storefront.js';

describe('storefrontProductsQuerySchema', () => {
  it('fills in defaults', () => {
    expect(storefrontProductsQuerySchema.parse({})).toEqual({
      lang: 'de',
      sort: 'name',
      offset: 0,
      limit: 24,
    });
  });

  it('reads a query string', () => {
    expect(
      storefrontProductsQuerySchema.parse({
        q: '  heft ',
        lang: 'fr',
        category: '3AB38157-0000-4000-8000-000000000000',
        sort: 'price-desc',
        offset: '24',
        limit: '12',
      }),
    ).toEqual({
      lang: 'fr',
      q: 'heft',
      category: '3ab38157-0000-4000-8000-000000000000',
      sort: 'price-desc',
      offset: 24,
      limit: 12,
    });
  });

  it('refuses unknown sorts, categories that are no id and pages too large', () => {
    const fails = (query: object) =>
      !storefrontProductsQuerySchema.safeParse(query).success;
    expect(fails({ sort: 'stock' })).toBe(true);
    expect(fails({ lang: 'es' })).toBe(true);
    expect(fails({ category: 'mathe' })).toBe(true);
    expect(fails({ offset: '-1' })).toBe(true);
    expect(fails({ limit: STOREFRONT_PAGE_MAX + 1 })).toBe(true);
  });
});
