// The shops list's search and type filter, kept in the URL (?q=…&type=…),
// so Back restores a list. The API does the searching, filtering and paging
// (GET /shops); tested in shop-list.test.ts.
import { SHOP_TYPES, type ShopType } from '@ecomshop/shared/constants';

export type ShopListSearch = {
  q?: string;
  type?: ShopType;
};

let lastSearch: ShopListSearch = {};

/**
 * The list's search params as last shown in this tab, so leaving a shop
 * (Save, Cancel, the breadcrumb) returns to the same filtered list.
 */
export function lastShopListSearch(): ShopListSearch {
  return lastSearch;
}

export function rememberShopListSearch(search: ShopListSearch) {
  lastSearch = search;
}

/**
 * Reads the list's URL search params. Unknown values are left out, so a
 * plain list keeps a plain URL (/shops).
 */
export function parseShopListSearch(
  search: Record<string, unknown>,
): ShopListSearch {
  const type = SHOP_TYPES.includes(search.type as ShopType)
    ? (search.type as ShopType)
    : undefined;
  return {
    // Kept as typed, so the search box shows it; the API trims it.
    ...(typeof search.q === 'string' && search.q !== '' ? { q: search.q } : {}),
    ...(type ? { type } : {}),
  };
}

/** The query string for one page of the list, from `offset` on. */
export function shopListQueryString(
  search: ShopListSearch,
  offset: number,
): string {
  const params = new URLSearchParams();
  const q = search.q?.trim();
  if (q) params.set('q', q);
  if (search.type) params.set('type', search.type);
  if (offset > 0) params.set('offset', String(offset));
  return params.toString();
}
