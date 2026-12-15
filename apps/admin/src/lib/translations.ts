// Products' and categories' texts in the other languages (German is on the
// product or category itself). Entered here or through the API by another
// tool; nothing is translated automatically.
import type {
  CategoryTranslation,
  CategoryTranslations,
  ProductTranslation,
  ProductTranslations,
} from '@ecomshop/shared';
import type { TranslationLocale } from '@ecomshop/shared/constants';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

/** Each language's name in itself, as the storefront's switcher shows it. */
export const LOCALE_LABELS: Record<TranslationLocale, string> = {
  fr: 'Français',
  it: 'Italiano',
  en: 'English',
};

const productBase = (productId: string) =>
  `/products/${encodeURIComponent(productId)}/translations`;

export const productTranslationsQuery = (productId: string) =>
  queryOptions({
    queryKey: ['products', 'translations', productId],
    queryFn: () => api<ProductTranslations>(productBase(productId)),
  });

/** Replaces a product's texts in one language; answers them as stored. */
export async function saveProductTranslation(
  productId: string,
  locale: TranslationLocale,
  input: ProductTranslation,
): Promise<ProductTranslation> {
  const saved = await api<ProductTranslation>(
    `${productBase(productId)}/${locale}`,
    { method: 'PUT', body: input },
  );
  queryClient.setQueryData(
    productTranslationsQuery(productId).queryKey,
    (all) => all && { ...all, [locale]: saved },
  );
  return saved;
}

const categoryBase = (shopId: string, id: string) =>
  `/shops/${encodeURIComponent(shopId)}/categories/${encodeURIComponent(id)}/translations`;

/** Read fresh each time the category's panel opens. */
export const categoryTranslationsQuery = (shopId: string, id: string) =>
  queryOptions({
    queryKey: ['category-translations', shopId, id],
    queryFn: () => api<CategoryTranslations>(categoryBase(shopId, id)),
    staleTime: 0,
    gcTime: 0,
  });

/** Sets a category's name in one language ('' for none). */
export function saveCategoryTranslation(
  shopId: string,
  id: string,
  locale: TranslationLocale,
  name: string,
): Promise<CategoryTranslation> {
  return api<CategoryTranslation>(`${categoryBase(shopId, id)}/${locale}`, {
    method: 'PUT',
    body: { name },
  });
}
