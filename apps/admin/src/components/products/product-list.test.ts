import { describe, expect, it } from 'vitest';
import type { Product } from '@ecomshop/shared';
import {
  filterProducts,
  pageOf,
  parseListSearch,
  sortProducts,
} from './product-list';

const noText = { b2c: '', b2b: '', edu: '' };

function product(
  sku: string,
  name: Partial<Product['name']>,
  extra: Partial<Product> = {},
): Product {
  return {
    id: sku,
    sku,
    name: { ...noText, ...name },
    shortDescription: noText,
    longDescription: noText,
    prices: { b2c: 1000, b2b: 800, edu: 900 },
    stock: 50,
    active: true,
    ...extra,
  };
}

const notebook = product('NB-1', { b2c: 'Notebook' });
const abacus = product(
  'AB_2',
  { edu: 'Abacus' },
  { prices: { b2c: null, b2b: null, edu: 990 }, stock: 5, active: false },
);
const pen = product(
  'PEN-3',
  { b2c: 'Pen', b2b: 'Pen, box of 10' },
  {
    prices: { b2c: 200, b2b: 150, edu: 180 },
    stock: 0,
  },
);
const all = [notebook, abacus, pen];

describe('parseListSearch', () => {
  it('keeps known values and drops defaults and junk', () => {
    expect(
      parseListSearch({
        q: 'pen',
        status: 'inactive',
        issue: 'no-price',
        sort: 'b2b',
        dir: 'desc',
        page: '3',
      }),
    ).toEqual({
      q: 'pen',
      status: 'inactive',
      issue: 'no-price',
      sort: 'b2b',
      dir: 'desc',
      page: 3,
    });
    expect(
      parseListSearch({
        q: '',
        status: 'all',
        issue: 'nope',
        sort: 'name',
        dir: 'up',
        page: 1,
      }),
    ).toEqual({});
    expect(parseListSearch({ page: '2.5' })).toEqual({});
    // Spaces stay while typing; filtering ignores them.
    expect(parseListSearch({ q: ' ab' })).toEqual({ q: ' ab' });
  });
});

describe('filterProducts', () => {
  it('searches every title version and the SKU', () => {
    expect(filterProducts(all, { q: 'box of' })).toEqual([pen]);
    expect(filterProducts(all, { q: 'ab_' })).toEqual([abacus]);
    expect(filterProducts(all, { q: 'abacus' })).toEqual([abacus]);
    expect(filterProducts(all, { q: '  ' })).toEqual(all);
  });

  it('filters by status and issue', () => {
    expect(filterProducts(all, { status: 'inactive' })).toEqual([abacus]);
    expect(filterProducts(all, { status: 'active' })).toEqual([notebook, pen]);
    expect(filterProducts(all, { issue: 'no-price' })).toEqual([abacus]);
    expect(filterProducts(all, { issue: 'low-stock' })).toEqual([abacus]);
    expect(filterProducts(all, { issue: 'out-of-stock' })).toEqual([pen]);
  });
});

describe('sortProducts', () => {
  const skus = (list: Product[]) => list.map((p) => p.sku);

  it('sorts by the shown title, falling back to another version', () => {
    expect(skus(sortProducts(all, {}))).toEqual(['AB_2', 'NB-1', 'PEN-3']);
    expect(skus(sortProducts(all, { dir: 'desc' }))).toEqual([
      'PEN-3',
      'NB-1',
      'AB_2',
    ]);
  });

  it('puts unset prices last in both directions', () => {
    expect(skus(sortProducts(all, { sort: 'b2c' }))).toEqual([
      'PEN-3',
      'NB-1',
      'AB_2',
    ]);
    expect(skus(sortProducts(all, { sort: 'b2c', dir: 'desc' }))).toEqual([
      'NB-1',
      'PEN-3',
      'AB_2',
    ]);
  });

  it('sorts by stock and SKU', () => {
    expect(skus(sortProducts(all, { sort: 'stock' }))).toEqual([
      'PEN-3',
      'AB_2',
      'NB-1',
    ]);
    expect(skus(sortProducts(all, { sort: 'sku' }))).toEqual([
      'AB_2',
      'NB-1',
      'PEN-3',
    ]);
  });
});

describe('pageOf', () => {
  const items = Array.from({ length: 120 }, (_, i) => i);

  it('slices pages of 50 and keeps the page in range', () => {
    expect(pageOf(items, 1)).toMatchObject({
      page: 1,
      pages: 3,
      from: 1,
      to: 50,
    });
    expect(pageOf(items, 3)).toMatchObject({ page: 3, from: 101, to: 120 });
    expect(pageOf(items, 3).items).toHaveLength(20);
    expect(pageOf(items, 9).page).toBe(3);
    expect(pageOf([], 2)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0 });
  });
});
