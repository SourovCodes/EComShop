// A shop's category tree (/shops/:shopId/categories). Each change saves at
// once and refreshes the tree from the server.
import type {
  Category,
  CategoryInputData,
  CategoryProductPage,
  ShopPage,
} from '@ecomshop/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api, upload } from './api';
import { queryClient } from './query-client';

/** The shops to pick from (up to 100, by name). */
export const shopChoicesQuery = () =>
  queryOptions({
    queryKey: ['shops', 'choices'],
    queryFn: () => api<ShopPage>('/shops?limit=100'),
  });

export const categoriesQuery = (shopId: string) =>
  queryOptions({
    queryKey: ['categories', shopId],
    queryFn: () => api<Category[]>(base(shopId)),
  });

/** A category's products, by title, 50 at a time. */
export const categoryProductsQuery = (shopId: string, id: string) =>
  infiniteQueryOptions({
    queryKey: ['categories', shopId, id, 'products'],
    queryFn: ({ pageParam }) =>
      api<CategoryProductPage>(
        `${base(shopId)}/${encodeURIComponent(id)}/products?offset=${pageParam}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });

/** Puts a product in a category, or takes it out; saved at once. */
export async function setInCategory(
  shopId: string,
  id: string,
  productId: string,
  inIt: boolean,
) {
  try {
    await api<void>(
      `${base(shopId)}/${encodeURIComponent(id)}/products/${encodeURIComponent(productId)}`,
      { method: inIt ? 'PUT' : 'DELETE' },
    );
  } finally {
    // The list, the tree's counts, and the product's own page.
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: categoryProductsQuery(shopId, id).queryKey,
      }),
      refreshCategories(shopId),
      queryClient.invalidateQueries({
        queryKey: ['products', 'one', productId],
      }),
    ]);
  }
}

/**
 * Every shop's tree (the first 100 shops), for the product form: fresh, so
 * the pickers know every category the product may be in.
 */
export async function loadAllCategories() {
  const shops = await queryClient.fetchQuery({
    ...shopChoicesQuery(),
    staleTime: 0,
  });
  await Promise.all(
    shops.items.map((shop) =>
      queryClient.fetchQuery({ ...categoriesQuery(shop.id), staleTime: 0 }),
    ),
  );
}

const base = (shopId: string) =>
  `/shops/${encodeURIComponent(shopId)}/categories`;

/** Creates a category (no `id`) or replaces every field of one. */
export async function saveCategory(
  shopId: string,
  input: CategoryInputData,
  id?: string,
): Promise<Category> {
  const category = await api<Category>(
    id ? `${base(shopId)}/${encodeURIComponent(id)}` : base(shopId),
    { method: id ? 'PUT' : 'POST', body: input },
  ).catch(refreshAndThrow(shopId));
  await refreshCategories(shopId);
  return category;
}

/** Sets or replaces a category's picture; refetch the tree afterwards. */
export function uploadCategoryImage(
  shopId: string,
  id: string,
  file: File,
  onProgress?: (sent: number) => void,
  signal?: AbortSignal,
): Promise<Category> {
  return upload<Category>(
    `${base(shopId)}/${encodeURIComponent(id)}/image`,
    file,
    onProgress,
    signal,
    'PUT',
  );
}

export async function removeCategoryImage(shopId: string, id: string) {
  await api<void>(`${base(shopId)}/${encodeURIComponent(id)}/image`, {
    method: 'DELETE',
  });
}

/**
 * Deletes a category. The tree is refreshed afterwards, not awaited, so the
 * panel can close before the category leaves the tree.
 */
export async function deleteCategory(shopId: string, id: string) {
  await api<void>(`${base(shopId)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  }).catch(refreshAndThrow(shopId));
  void refreshCategories(shopId);
}

/**
 * `ids`: every category under `parentId`, in the new order. Shown at once;
 * if the server refuses, the tree is read from it again.
 */
export async function reorderCategories(
  shopId: string,
  parentId: string | null,
  ids: string[],
) {
  const key = categoriesQuery(shopId).queryKey;
  // A refetch already on its way would put the old order back.
  await queryClient.cancelQueries({ queryKey: key, exact: true });
  queryClient.setQueryData(key, (list) =>
    list?.map((category) =>
      ids.includes(category.id)
        ? { ...category, position: ids.indexOf(category.id) }
        : category,
    ),
  );
  try {
    const saved = await api<Category[]>(`${base(shopId)}/order`, {
      method: 'PUT',
      body: { parentId, ids },
    });
    queryClient.setQueryData(key, saved);
  } catch (error) {
    await refreshCategories(shopId).catch(() => undefined);
    throw error;
  }
}

/**
 * After a refused change the tree may be out of date (e.g. the category was
 * deleted elsewhere): read it again, and pass the error on.
 */
function refreshAndThrow(shopId: string) {
  return (error: unknown): never => {
    void refreshCategories(shopId);
    throw error;
  };
}

export function refreshCategories(shopId: string) {
  return queryClient.refetchQueries({
    queryKey: categoriesQuery(shopId).queryKey,
    exact: true,
  });
}
