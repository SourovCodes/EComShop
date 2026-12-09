// The products list's search, filters, sorting and pages, kept in the URL
// (?q=…&status=…), so Back restores a list and other pages (the dashboard)
// can link to a filtered one. Pure functions, tested in product-list.test.ts.
import { type Product, productText } from '@ecomshop/shared';
import type { ShopType } from '@ecomshop/shared/constants';

let lastSearch: ListSearch = {};

/**
 * The list's search params as last shown in this tab, so leaving a product
 * (Save, Cancel, the breadcrumb) returns to the same filtered, sorted page.
 */
export function lastListSearch(): ListSearch {
  return lastSearch;
}

export function rememberListSearch(search: ListSearch) {
  lastSearch = search;
}

/** At or below this stock, a product counts as low on stock (but not out). */
export const LOW_STOCK = 20;
export const PAGE_SIZE = 50;

export const STATUSES = ['all', 'active', 'inactive'] as const;
export const ISSUES = [
  'none',
  'no-price',
  'low-stock',
  'out-of-stock',
] as const;
export const SORTS = ['name', 'sku', 'b2c', 'b2b', 'edu', 'stock'] as const;

export type Status = (typeof STATUSES)[number];
export type Issue = (typeof ISSUES)[number];
export type Sort = (typeof SORTS)[number];

export type ListSearch = {
  q?: string;
  status?: Status;
  issue?: Issue;
  sort?: Sort;
  dir?: 'asc' | 'desc';
  page?: number;
};

function oneOf<T extends string>(
  values: readonly T[],
  value: unknown,
): T | undefined {
  return values.includes(value as T) ? (value as T) : undefined;
}

/**
 * Reads the list's URL search params. Unknown or default values are left
 * out, so a plain list keeps a plain URL (/products).
 */
export function parseListSearch(search: Record<string, unknown>): ListSearch {
  const page = Number(search.page);
  const status = oneOf(STATUSES, search.status);
  const issue = oneOf(ISSUES, search.issue);
  const sort = oneOf(SORTS, search.sort);
  return {
    // Kept as typed (spaces too), so the search box shows what was typed;
    // filterProducts trims it.
    ...(typeof search.q === 'string' && search.q !== '' ? { q: search.q } : {}),
    ...(status && status !== 'all' ? { status } : {}),
    ...(issue && issue !== 'none' ? { issue } : {}),
    ...(sort && sort !== 'name' ? { sort } : {}),
    ...(search.dir === 'desc' ? { dir: 'desc' as const } : {}),
    ...(Number.isInteger(page) && page > 1 ? { page } : {}),
  };
}

/** The title the list shows: B2C's, else the first filled version's. */
export function listTitle(product: Product): string {
  return productText(product, 'b2c').name;
}

export function hasMissingPrice(product: Product): boolean {
  return Object.values(product.prices).some((price) => price === null);
}

export function isLowStock(product: Product): boolean {
  return product.stock > 0 && product.stock <= LOW_STOCK;
}

export function isOutOfStock(product: Product): boolean {
  return product.stock <= 0;
}

function matchesIssue(product: Product, issue: Issue): boolean {
  switch (issue) {
    case 'no-price':
      return hasMissingPrice(product);
    case 'low-stock':
      return isLowStock(product);
    case 'out-of-stock':
      return isOutOfStock(product);
    case 'none':
      return true;
  }
}

/** The products that match the search text, status and issue filters. */
export function filterProducts(
  products: Product[],
  { q = '', status = 'all', issue = 'none' }: ListSearch,
): Product[] {
  const query = q.trim().toLowerCase();
  return products.filter(
    (product) =>
      (status === 'all' || product.active === (status === 'active')) &&
      matchesIssue(product, issue) &&
      // Any version of the title matches, or the SKU.
      (query === '' ||
        Object.values(product.name).some((name) =>
          name.toLowerCase().includes(query),
        ) ||
        product.sku.toLowerCase().includes(query)),
  );
}

const collator = new Intl.Collator('de-CH', { numeric: true });

/**
 * Sorted copy. Unset prices always come last, whichever the direction;
 * ties keep the title order.
 */
export function sortProducts(
  products: Product[],
  { sort = 'name', dir = 'asc' }: ListSearch,
): Product[] {
  const sign = dir === 'desc' ? -1 : 1;
  const byTitle = (a: Product, b: Product) =>
    collator.compare(listTitle(a), listTitle(b));
  const compare = (a: Product, b: Product): number => {
    switch (sort) {
      case 'name':
        return sign * byTitle(a, b);
      case 'sku':
        return sign * collator.compare(a.sku, b.sku);
      case 'stock':
        return sign * (a.stock - b.stock) || byTitle(a, b);
      default: {
        const type: ShopType = sort;
        const x = a.prices[type];
        const y = b.prices[type];
        if (x === null || y === null) {
          return (x === null ? 1 : 0) - (y === null ? 1 : 0) || byTitle(a, b);
        }
        return sign * (x - y) || byTitle(a, b);
      }
    }
  };
  return [...products].sort(compare);
}

/** One page of the list, with the page number kept within range. */
export function pageOf<T>(items: T[], page = 1) {
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.floor(page)), pages);
  const start = (current - 1) * PAGE_SIZE;
  return {
    items: items.slice(start, start + PAGE_SIZE),
    page: current,
    pages,
    /** 1-based positions of the first and last shown item (0 when none). */
    from: items.length === 0 ? 0 : start + 1,
    to: Math.min(start + PAGE_SIZE, items.length),
  };
}
