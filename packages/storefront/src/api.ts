import 'server-only';
import { cacheLife } from 'next/cache';
import type {
  StorefrontProduct,
  StorefrontProductPage,
  StorefrontShop,
} from '@ecomshop/shared';

// Reads the shop's catalog from the API's public storefront endpoints, on
// the server only. Each app sets SHOP_ID (its shop) and API_INTERNAL_URL
// (default: the local API) at runtime. Answers are cached for a minute
// (`cacheLife('minutes')`), so pages stay fast and edits show up soon.

function settings() {
  const shopId = process.env.SHOP_ID?.trim();
  if (!shopId) {
    throw new Error(
      'SHOP_ID is not set: give the storefront its shop’s id (from the admin).',
    );
  }
  const apiUrl = (
    process.env.API_INTERNAL_URL || 'http://localhost:4000'
  ).replace(/\/$/, '');
  return { base: `${apiUrl}/storefront/shops/${encodeURIComponent(shopId)}` };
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

export async function getShop(): Promise<StorefrontShop | null> {
  'use cache';
  cacheLife('minutes');
  return get<StorefrontShop>('');
}

/** One page of the shop's active products (page 1 first). */
export async function getProducts(
  page: number,
  pageSize: number,
): Promise<StorefrontProductPage> {
  'use cache';
  cacheLife('minutes');
  const offset = (page - 1) * pageSize;
  const answer = await get<StorefrontProductPage>(
    `/products?offset=${offset}&limit=${pageSize}`,
  );
  if (!answer) throw new Error('The shop wasn’t found: check SHOP_ID.');
  return answer;
}

/** An active product, or null (unknown, inactive, or not a product id). */
export async function getProduct(
  id: string,
): Promise<StorefrontProduct | null> {
  'use cache';
  cacheLife('minutes');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return get<StorefrontProduct>(`/products/${id}`);
}
