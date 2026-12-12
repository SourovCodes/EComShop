import { WORDPRESS_PREVIEW_LIST_MAX } from '@ecomshop/shared';
import { describe, expect, it } from 'vitest';
import type { WooCategory, WooProduct } from './woocommerce.client.js';
import {
  planWordPressTakeover,
  type OurCategory,
  type WordPressTakeoverInput,
} from './wordpress-takeover-plan.js';

const ours = (sku: string, active = true) => ({
  id: `id-${sku}`,
  sku,
  name: `Ours ${sku}`,
  active,
});
const woo = (
  id: number,
  sku: string,
  extra: Partial<WooProduct> = {},
): WooProduct => ({
  id,
  sku,
  name: `Woo ${id}`,
  status: 'publish',
  type: 'simple',
  slug: `woo-${id}`,
  ...extra,
});
const plan = (input: Partial<WordPressTakeoverInput>) =>
  planWordPressTakeover({
    products: [],
    categories: [],
    wooProducts: [],
    wooCategories: [],
    ...input,
  });

describe('planWordPressTakeover: products', () => {
  it('matches by SKU ignoring case, and sorts SKUs by number', () => {
    const result = plan({
      products: [ours('A-10'), ours('a-9'), ours('NEW-1', false)],
      wooProducts: [woo(5, 'a-10'), woo(6, 'A-9'), woo(7, ''), woo(8, 'OLD')],
    });
    expect(
      result.products.matched.items.map(({ ours, woo }) => [ours.sku, woo.id]),
    ).toEqual([
      ['a-9', 6],
      ['A-10', 5],
    ]);
    expect(result.products.toCreate).toEqual({
      total: 1,
      items: [ours('NEW-1', false)],
    });
    // Without a SKU last.
    expect(result.products.unknown.items.map((item) => item.id)).toEqual([
      8, 7,
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('matches the lowest id when WooCommerce has a SKU twice', () => {
    const result = plan({
      products: [ours('X')],
      wooProducts: [woo(9, 'x'), woo(3, 'X')],
    });
    expect(result.products.matched.items[0].woo.id).toBe(3);
    expect(result.products.unknown.items.map((item) => item.id)).toEqual([9]);
    expect(result.warnings[0]).toContain('1 WooCommerce product has the SKU');
  });

  it('warns about variable products, matched or not', () => {
    const result = plan({
      products: [ours('V')],
      wooProducts: [
        woo(1, 'V', { type: 'variable' }),
        woo(2, 'W', { type: 'variable' }),
      ],
    });
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toContain('“V (variable)”');
    expect(result.warnings[1]).toContain('2 variable products');
  });

  it('sends the first items of a long list, with the whole count', () => {
    const many = Array.from(
      { length: WORDPRESS_PREVIEW_LIST_MAX + 5 },
      (_, n) => ours(`S-${n}`),
    );
    const result = plan({ products: many });
    expect(result.products.toCreate.total).toBe(WORDPRESS_PREVIEW_LIST_MAX + 5);
    expect(result.products.toCreate.items).toHaveLength(
      WORDPRESS_PREVIEW_LIST_MAX,
    );
  });
});

describe('planWordPressTakeover: categories', () => {
  const category = (
    id: string,
    name: string,
    parentId: string | null = null,
    position = 0,
  ): OurCategory => ({ id, name, parentId, position });
  const wooCategory = (id: number, name: string, parent = 0): WooCategory => ({
    id,
    name,
    parent,
    menuOrder: 0,
    slug: name.toLowerCase(),
  });

  it('matches by names from the top, ignoring case and spacing', () => {
    const result = plan({
      categories: [
        category('books', 'Bücher'),
        category('novels', 'Romane', 'books', 0),
        category('kids', 'Kinder  Bücher', 'books', 1),
        category('toys', 'Spielzeug', null, 1),
      ],
      wooCategories: [
        wooCategory(1, 'bücher'),
        wooCategory(2, 'Kinder Bücher', 1),
        wooCategory(3, 'Romane'), // at the top there, not under Bücher
        wooCategory(4, 'Uncategorized'),
      ],
    });
    expect(result.categories.matched.items).toEqual([
      { path: ['Bücher'], id: 'books', wooId: 1 },
      { path: ['Bücher', 'Kinder  Bücher'], id: 'kids', wooId: 2 },
    ]);
    expect(result.categories.toCreate.items).toEqual([
      { path: ['Bücher', 'Romane'], id: 'novels', wooId: null },
      { path: ['Spielzeug'], id: 'toys', wooId: null },
    ]);
    expect(result.categories.unknown.items).toEqual([
      { path: ['Romane'], id: null, wooId: 3 },
      { path: ['Uncategorized'], id: null, wooId: 4 },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('warns about names twice on either side and missing parents', () => {
    const result = plan({
      categories: [category('a', 'Tools'), category('b', 'tools', null, 1)],
      wooCategories: [
        wooCategory(1, 'Tools'),
        wooCategory(2, 'TOOLS'),
        wooCategory(3, 'Lost', 99),
      ],
    });
    expect(result.categories.matched.items).toEqual([
      { path: ['Tools'], id: 'a', wooId: 1 },
    ]);
    expect(result.categories.toCreate.items).toEqual([
      { path: ['tools'], id: 'b', wooId: null },
    ]);
    expect(result.categories.unknown.items.map((item) => item.wooId)).toEqual([
      3, 2,
    ]);
    expect(result.warnings).toHaveLength(3);
    expect(result.warnings[0]).toContain('a parent WooCommerce didn’t send');
    expect(result.warnings[1]).toContain('“TOOLS”');
    expect(result.warnings[2]).toContain('rename one');
  });
});
