import 'server-only';
import { cacheLife } from 'next/cache';
import type {
  StorefrontProduct,
  StorefrontProductPage,
  StorefrontShop,
} from '@ecomshop/shared';
import type { Locale } from './i18n';

// Reads the shop's catalog from the API's public storefront endpoints, on
// the server only. Each app sets SHOP_ID (its shop) and API_INTERNAL_URL
// (default: the local API) at runtime. Answers are cached for a minute
// (`cacheLife('minutes')`), so pages stay fast and edits show up soon.
// Product texts come in the page's language (`?lang=`), each one in German
// where it has no translation; every language is cached on its own.
// Errors aren't cached, so a fixed setting works on the next request.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `value` is shaped like the API's ids (any UUID version). */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

function settings() {
  const shopId = process.env.SHOP_ID?.trim();
  if (!shopId) {
    throw new Error(
      'SHOP_ID is not set: give the storefront its shop’s id (from the admin).',
    );
  }
  if (!isUuid(shopId)) {
    throw new Error(
      `SHOP_ID "${shopId}" is not a shop id: use the id from the shop’s page in the admin.`,
    );
  }
  const apiUrl = (
    process.env.API_INTERNAL_URL || 'http://localhost:4000'
  ).replace(/\/$/, '');
  return { base: `${apiUrl}/storefront/shops/${shopId}` };
}

/** GET from the shop's endpoints; null for a 404, an error for anything else. */
async function get<T>(path: string): Promise<T | null> {
  const response = await fetch(`${settings().base}${path}`, {
    headers: { accept: 'application/json' },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`The API answered ${response.status} for ${path}`);
  }
  return (await response.json()) as T;
}

/** The shop; an error when SHOP_ID names no shop. */
export async function getShop(): Promise<StorefrontShop> {
  'use cache';
  cacheLife('minutes');
  const shop = await get<StorefrontShop>('');
  if (!shop) {
    throw new Error(
      `There is no shop with SHOP_ID ${process.env.SHOP_ID?.trim()}: check the id in the admin.`,
    );
  }
  return shop;
}

/** One page of the shop's active products (page 1 first), in `locale`. */
export async function getProducts(
  page: number,
  pageSize: number,
  locale: Locale,
): Promise<StorefrontProductPage> {
  'use cache';
  cacheLife('minutes');
  const offset = (page - 1) * pageSize;
  const answer = await get<StorefrontProductPage>(
    `/products?lang=${locale}&offset=${offset}&limit=${pageSize}`,
  );
  if (!answer) {
    throw new Error(
      `There is no shop with SHOP_ID ${process.env.SHOP_ID?.trim()}: check the id in the admin.`,
    );
  }
  return answer;
}

/**
 * An active product in `locale`, or null (unknown, inactive, or not a
 * product id).
 */
export async function getProduct(
  id: string,
  locale: Locale,
): Promise<StorefrontProduct | null> {
  'use cache';
  cacheLife('minutes');
  if (!isUuid(id)) return null;
  return get<StorefrontProduct>(`/products/${id}?lang=${locale}`);
}
