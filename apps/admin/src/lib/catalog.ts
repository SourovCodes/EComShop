// Shops and products from the API (/shops, /products), cached with
// TanStack Query. Loaders call `queryClient.ensureQueryData(...)` and pages
// read the same options with `useSuspenseQuery`.
import type {
  Product,
  ProductInputData,
  Shop,
  ShopInputData,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';
import { api, ApiError } from './api';
import { queryClient } from './query-client';

export type ListView = 'active' | 'archived';

const archivedParam = (view: ListView) =>
  view === 'archived' ? '?archived=true' : '';

export const shopsQuery = (view: ListView = 'active') =>
  queryOptions({
    queryKey: ['shops', 'list', view],
    queryFn: () => api<Shop[]>(`/shops${archivedParam(view)}`),
  });

export const shopQuery = (id: string) =>
  queryOptions({
    queryKey: ['shops', 'one', id],
    queryFn: () => api<Shop>(`/shops/${encodeURIComponent(id)}`),
  });

export const productsQuery = (view: ListView = 'active') =>
  queryOptions({
    queryKey: ['products', 'list', view],
    queryFn: () => api<Product[]>(`/products${archivedParam(view)}`),
  });

export const productQuery = (id: string) =>
  queryOptions({
    queryKey: ['products', 'one', id],
    queryFn: () => api<Product>(`/products/${encodeURIComponent(id)}`),
  });

/** Creates a shop, or replaces every field of one (`id`). */
export async function saveShop(
  input: ShopInputData,
  id?: string,
): Promise<Shop> {
  const shop = await api<Shop>(id ? `/shops/${id}` : '/shops', {
    method: id ? 'PUT' : 'POST',
    body: input,
  });
  await shopChanged(shop);
  return shop;
}

export async function setShopArchived(
  id: string,
  archived: boolean,
): Promise<Shop> {
  const shop = await api<Shop>(
    `/shops/${id}/${archived ? 'archive' : 'restore'}`,
    { method: 'POST' },
  );
  await shopChanged(shop);
  return shop;
}

/** Creates a product, or replaces every field and its shops (`id`). */
export async function saveProduct(
  input: ProductInputData,
  id?: string,
): Promise<Product> {
  const product = await api<Product>(id ? `/products/${id}` : '/products', {
    method: id ? 'PUT' : 'POST',
    body: input,
  });
  await productChanged(product);
  return product;
}

export async function setProductArchived(
  id: string,
  archived: boolean,
): Promise<Product> {
  const product = await api<Product>(
    `/products/${id}/${archived ? 'archive' : 'restore'}`,
    { method: 'POST' },
  );
  await productChanged(product);
  return product;
}

// Keep the saved row, and refetch the lists it may have moved in or out of.
async function shopChanged(shop: Shop) {
  queryClient.setQueryData(shopQuery(shop.id).queryKey, shop);
  // `all`: also the lists no page shows right now, so the page a save
  // navigates to finds them fresh instead of showing the old rows first.
  await queryClient.invalidateQueries({
    queryKey: ['shops', 'list'],
    refetchType: 'all',
  });
}

async function productChanged(product: Product) {
  queryClient.setQueryData(productQuery(product.id).queryKey, product);
  // The shops list counts products, so it goes stale too.
  await queryClient.invalidateQueries({
    queryKey: ['products', 'list'],
    refetchType: 'all',
  });
}

/** Reads `?view=archived` on the list pages. */
export function validateListSearch(search: Record<string, unknown>): {
  view?: ListView;
} {
  return search.view === 'archived' ? { view: 'archived' } : {};
}

/**
 * Runs a page loader's fetch, turning "no such row" (404, or 400 for an id
 * that isn't a UUID) into the route's not-found page.
 */
export async function loadOrNotFound<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 400)
    ) {
      throw notFound();
    }
    throw error;
  }
}
