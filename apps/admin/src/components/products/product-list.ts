// The products list's search, filters and sorting, kept in the URL
// (?q=…&status=…), so Back restores a list and other pages (the dashboard)
// can link to a filtered one. The API does the searching, filtering,
// sorting and paging (GET /products); tested in product-list.test.ts.
import {
  PRODUCT_ISSUES,
  PRODUCT_SORTS,
  PRODUCT_STATUSES,
  type ProductIssue,
  type ProductListItem,
  type ProductSort,
  type ProductStatus,
  productListQuerySchema,
} from '@ecomshop/shared';

export type Status = ProductStatus;
export type Issue = ProductIssue;
export type Sort = ProductSort;

export type ListSearch = {
  q?: string;
  status?: Status;
  issue?: Issue;
  sort?: Sort;
  dir?: 'asc' | 'desc';
  /** A manufacturer's id, or "none" for products without one. */
  manufacturer?: string;
};

/** The API's own check, so a filter it would refuse (400) is dropped. */
function manufacturerFilter(value: unknown): string | undefined {
  const parsed = productListQuerySchema.shape.manufacturer.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

let lastSearch: ListSearch = {};

/**
 * The list's search params as last shown in this tab, so leaving a product
 * (Save, Cancel, the breadcrumb) returns to the same filtered, sorted list.
 */
export function lastListSearch(): ListSearch {
  return lastSearch;
}

export function rememberListSearch(search: ListSearch) {
  lastSearch = search;
}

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
  const status = oneOf(PRODUCT_STATUSES, search.status);
  const issue = oneOf(PRODUCT_ISSUES, search.issue);
  const sort = oneOf(PRODUCT_SORTS, search.sort);
  return {
    // Kept as typed (spaces too), so the search box shows what was typed;
    // the API trims it.
    ...(typeof search.q === 'string' && search.q !== '' ? { q: search.q } : {}),
    ...(status && status !== 'all' ? { status } : {}),
    ...(issue && issue !== 'none' ? { issue } : {}),
    ...(sort && sort !== 'name' ? { sort } : {}),
    ...(search.dir === 'desc' ? { dir: 'desc' as const } : {}),
    ...(manufacturerFilter(search.manufacturer)
      ? { manufacturer: manufacturerFilter(search.manufacturer) }
      : {}),
  };
}

/** The query string for one page of the list, from `offset` on. */
export function listQueryString(search: ListSearch, offset: number): string {
  const params = new URLSearchParams();
  const q = search.q?.trim();
  if (q) params.set('q', q);
  if (search.status) params.set('status', search.status);
  if (search.issue) params.set('issue', search.issue);
  if (search.sort) params.set('sort', search.sort);
  if (search.dir) params.set('dir', search.dir);
  if (search.manufacturer) params.set('manufacturer', search.manufacturer);
  if (offset > 0) params.set('offset', String(offset));
  return params.toString();
}

/** The title the list shows: B2C's, else the first filled version's. */
export function listTitle(product: Pick<ProductListItem, 'name'>): string {
  const { b2c, b2b, edu } = product.name;
  return b2c || b2b || edu;
}
