// Products' texts and categories' names in the storefront's other
// languages (French, Italian, English). The catalog's own are German.
import type {
  CategoryTranslationInput,
  CategoryTranslations,
  ProductTexts,
  ProductTranslation,
  ProductTranslations,
  TranslationLanguage,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

export const LANGUAGE_LABELS: Record<TranslationLanguage, string> = {
  fr: 'French',
  it: 'Italian',
  en: 'English',
};

export const productTranslationsQuery = (productId: string) =>
  queryOptions({
    queryKey: ['products', 'translations', productId],
    queryFn: () =>
      api<ProductTranslations>(
        `/products/${encodeURIComponent(productId)}/translations`,
      ),
  });

/** Replaces the product's texts in a language; all empty removes them. */
export async function saveProductTranslation(
  productId: string,
  language: TranslationLanguage,
  texts: ProductTexts,
): Promise<ProductTranslation | null> {
  const { translation } = await api<{ translation: ProductTranslation | null }>(
    `/products/${encodeURIComponent(productId)}/translations/${language}`,
    { method: 'PUT', body: texts },
  );
  queryClient.setQueryData(
    productTranslationsQuery(productId).queryKey,
    (now) =>
      now && {
        ...now,
        translations: { ...now.translations, [language]: translation },
      },
  );
  return translation;
}

/** Every category of the shop with its translated names. */
export const categoryTranslationsQuery = (shopId: string) =>
  queryOptions({
    queryKey: ['categories', shopId, 'translations'],
    queryFn: () =>
      api<CategoryTranslations[]>(
        `/shops/${encodeURIComponent(shopId)}/category-translations`,
      ),
  });

/** Replaces a category's names in every language ('' for none). */
export async function saveCategoryTranslations(
  shopId: string,
  categoryId: string,
  names: CategoryTranslationInput,
): Promise<CategoryTranslations> {
  const saved = await api<CategoryTranslations>(
    `/shops/${encodeURIComponent(shopId)}/category-translations/${encodeURIComponent(categoryId)}`,
    { method: 'PUT', body: names },
  );
  // Added when the list read earlier doesn't have the category yet.
  queryClient.setQueryData(
    categoryTranslationsQuery(shopId).queryKey,
    (now) =>
      now && [...now.filter((entry) => entry.categoryId !== categoryId), saved],
  );
  return saved;
}
