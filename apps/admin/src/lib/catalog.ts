// Shops and products from the API (/shops, /products), cached with
// TanStack Query. Loaders call `queryClient.ensureQueryData(...)` and pages
// read the same options with `useSuspenseQuery`.
import type {
  Product,
  ProductInputData,
  ProductPage,
  ProductStats,
  Shop,
  ShopInputData,
  ShopPage,
} from '@ecomshop/shared';
import {
  type InfiniteData,
  type QueryKey,
  infiniteQueryOptions,
  queryOptions,
} from '@tanstack/react-query';
import { SHOP_TYPES, type ShopType } from '@ecomshop/shared/constants';
import {
  type ListSearch,
  listQueryString,
} from '@/components/products/product-list';
import {
  type ShopListSearch,
  shopListQueryString,
} from '@/components/shops/shop-list';
import { notFound } from '@tanstack/react-router';
import { api, ApiError } from './api';
import { queryClient } from './query-client';

/** The shops list, a page (50) at a time, as it scrolls. */
export const shopListQuery = (search: ShopListSearch) =>
  infiniteQueryOptions({
    queryKey: ['shops', 'list', shopListQueryString(search, 0)],
    queryFn: ({ pageParam }) =>
      api<ShopPage>(`/shops?${shopListQueryString(search, pageParam)}`),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });

/** How many shops there are, for the dashboard: a list's total. */
/** The dashboard's first shops (by name) and how many there are. */
export const DASHBOARD_SHOPS = 5;
export const dashboardShopsQuery = () =>
  queryOptions({
    // Under ['shops', 'count'], which every shop save refetches.
    queryKey: ['shops', 'count', 'first', DASHBOARD_SHOPS],
    queryFn: () => api<ShopPage>(`/shops?limit=${DASHBOARD_SHOPS}`),
  });

/**
 * How many shops there are of each type, for a product's "Can it be
 * bought?" card: each type's list total.
 */
export const shopTypeCountsQuery = () =>
  queryOptions({
    queryKey: ['shops', 'type-counts'],
    queryFn: async (): Promise<Record<ShopType, number>> => {
      const [b2c, b2b, edu] = await Promise.all(
        SHOP_TYPES.map(
          async (type) =>
            (await api<ShopPage>(`/shops?type=${type}&limit=1`)).total,
        ),
      );
      return { b2c, b2b, edu };
    },
  });

export const shopQuery = (id: string) =>
  queryOptions({
    queryKey: ['shops', 'one', id],
    queryFn: () => api<Shop>(`/shops/${encodeURIComponent(id)}`),
  });

/** The products list, a page (50) at a time, as it scrolls. */
export const productListQuery = (search: ListSearch) =>
  infiniteQueryOptions({
    queryKey: ['products', 'list', listQueryString(search, 0)],
    queryFn: ({ pageParam }) =>
      api<ProductPage>(`/products?${listQueryString(search, pageParam)}`),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });

/** Counts over every product, for the dashboard and the list's header. */
export const productStatsQuery = () =>
  queryOptions({
    queryKey: ['products', 'stats'],
    queryFn: () => api<ProductStats>('/products/stats'),
  });

export const productQuery = (id: string) =>
  queryOptions({
    queryKey: ['products', 'one', id],
    queryFn: () => api<Product>(`/products/${encodeURIComponent(id)}`),
  });

/**
 * Saves what is edited of a shop. Shops aren't created here: they are
 * written in code (SHOPS in shared).
 */
export async function saveShop(
  input: ShopInputData,
  id: string,
): Promise<Shop> {
  const shop = await api<Shop>(`/shops/${id}`, { method: 'PUT', body: input });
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

/**
 * A Kontor product's links to categories made here (Kontor's categories
 * in `categoryIds` are left to the Kontor sync).
 */
export async function saveLocalCategories(
  id: string,
  categoryIds: string[],
): Promise<Product> {
  const product = await api<Product>(
    `/products/${encodeURIComponent(id)}/local-categories`,
    { method: 'PUT', body: { categoryIds } },
  );
  await productChanged(product);
  return product;
}

/**
 * The product's links to categories, as far as you may change them (a
 * shop manager: only their shops' categories; the rest stay).
 */
export async function saveProductCategories(
  id: string,
  categoryIds: string[],
): Promise<Product> {
  const product = await api<Product>(
    `/products/${encodeURIComponent(id)}/categories`,
    { method: 'PUT', body: { categoryIds } },
  );
  await productChanged(product);
  return product;
}

// Keep the saved row, and refetch the lists that show it.
async function shopChanged(shop: Shop) {
  queryClient.setQueryData(shopQuery(shop.id).queryKey, shop);
  // `all`: also when no page shows the list right now, so the page a save
  // navigates to finds it fresh instead of showing the old rows first.
  // Every cached list (each search and filter) and the count.
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: ['shops', 'list'],
      refetchType: 'all',
    }),
    queryClient.invalidateQueries({
      queryKey: ['shops', 'count'],
      refetchType: 'all',
    }),
    // The shop picker on the categories page.
    queryClient.invalidateQueries({
      queryKey: ['shops', 'choices'],
      refetchType: 'all',
    }),
    // A new shop, or one whose type changed, changes these.
    queryClient.invalidateQueries({ queryKey: ['shops', 'type-counts'] }),
  ]);
}

async function productChanged(product: Product) {
  queryClient.setQueryData(productQuery(product.id).queryKey, product);
  // Its texts may have changed: translations made from them say so.
  void queryClient.invalidateQueries({
    queryKey: ['products', 'translations', product.id],
  });
  // Every cached list (each search and filter) and the counts.
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: ['products', 'list'],
      refetchType: 'all',
    }),
    queryClient.invalidateQueries({
      queryKey: ['products', 'stats'],
      refetchType: 'all',
    }),
    // Its categories may have changed: the trees' counts and their lists.
    queryClient.invalidateQueries({ queryKey: ['categories'] }),
    // So may its manufacturer: their product counts.
    queryClient.invalidateQueries({ queryKey: ['manufacturers'] }),
  ]);
}

/**
 * Loads a list again from its first page only, dropping the pages after it
 * (they load again as the list scrolls). Refetching the list itself would
 * ask for every page it holds, one after another.
 */
export async function refetchFromStart(queryKey: QueryKey) {
  queryClient.setQueryData<InfiniteData<unknown, number>>(
    queryKey,
    (data) =>
      data && {
        pages: data.pages.slice(0, 1),
        pageParams: data.pageParams.slice(0, 1),
      },
  );
  await queryClient.refetchQueries({ queryKey, exact: true });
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
