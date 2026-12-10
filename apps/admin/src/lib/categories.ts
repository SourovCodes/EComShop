// A shop's category tree (/shops/:shopId/categories). Each change saves at
// once and refreshes the tree from the server.
import type { Category, CategoryInputData, ShopPage } from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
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
  );
  await refresh(shopId);
  return category;
}

export async function deleteCategory(shopId: string, id: string) {
  await api<void>(`${base(shopId)}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await refresh(shopId);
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
    await refresh(shopId).catch(() => undefined);
    throw error;
  }
}

function refresh(shopId: string) {
  return queryClient.refetchQueries({
    queryKey: categoriesQuery(shopId).queryKey,
    exact: true,
  });
}
