import { cacheLife } from 'next/cache';
import type {
  StorefrontCategory,
  StorefrontManufacturer,
  StorefrontProduct,
  StorefrontProductPage,
  StorefrontShop,
  StorefrontSort,
} from '@ecomshop/shared';
import { DEFAULT_LANGUAGE, isLanguage, type Language } from './i18n';

// What the pages read from the API's public catalog (/storefront/…). Every
// answer is kept for about a minute ('minutes'), so a change in the admin
// shows up here within a minute or so, and pages are served from the cache.
// Names and descriptions come in the language asked for where the catalog
// has them translated, and as it stores them (German) where not.

const API =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000';

/** Null for a 404; throws for anything else that isn't an answer. */
async function read<T>(path: string): Promise<T | null> {
  const response = await fetch(`${API}${path}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`The API answered ${response.status} for ${path}`);
  }
  return (await response.json()) as T;
}

/** The shop an app is for, by its key in code (SHOPS in shared). */
export async function getShop(key: string): Promise<StorefrontShop | null> {
  'use cache';
  cacheLife('minutes');
  return read<StorefrontShop>(
    `/storefront/shops/by-key/${encodeURIComponent(key)}`,
  );
}

/** The API refuses a language it doesn't know: ask for the default. */
function known(language: string): Language {
  return isLanguage(language) ? language : DEFAULT_LANGUAGE;
}

/** The shop's visible categories, each parent before what is under it. */
export async function getCategories(
  shopId: string,
  language: string,
): Promise<StorefrontCategory[]> {
  'use cache';
  cacheLife('minutes');
  return (
    (await read<StorefrontCategory[]>(
      `/storefront/shops/${shopId}/categories?lang=${known(language)}`,
    )) ?? []
  );
}

/** The shop's brands: manufacturers with active products, by name. */
export async function getManufacturers(
  shopId: string,
): Promise<StorefrontManufacturer[]> {
  'use cache';
  cacheLife('minutes');
  return (
    (await read<StorefrontManufacturer[]>(
      `/storefront/shops/${shopId}/manufacturers`,
    )) ?? []
  );
}

export type ProductsQuery = {
  q?: string;
  category?: string;
  manufacturer?: string;
  /** Only products in stock. */
  inStock?: boolean;
  sort?: StorefrontSort;
  offset?: number;
  limit?: number;
};

/** Null when the category isn't one the shop shows, or for an id that is none. */
export async function getProducts(
  shopId: string,
  language: string,
  query: ProductsQuery,
): Promise<StorefrontProductPage | null> {
  'use cache';
  cacheLife('minutes');
  const search = new URLSearchParams({ lang: known(language) });
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '' && value !== false) {
      search.set(key, String(value));
    }
  }
  return read<StorefrontProductPage>(
    `/storefront/shops/${shopId}/products?${search}`,
  );
}

export async function getProduct(
  shopId: string,
  sku: string,
  language: string,
): Promise<StorefrontProduct | null> {
  'use cache';
  cacheLife('minutes');
  // What a SKU can be; anything else is no product.
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(sku)) return null;
  return read<StorefrontProduct>(
    `/storefront/shops/${shopId}/products/${sku}?lang=${known(language)}`,
  );
}
