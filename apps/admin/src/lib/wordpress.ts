// A shop's WordPress (WooCommerce) site: connecting it, testing it and
// previewing the takeover.
import type {
  WordPressConnection,
  WordPressConnectionAnswer,
  WordPressConnectionInputData,
  WordPressConnectionTest,
  WordPressCategorySendPreview,
  WordPressCategorySendResult,
  WordPressPreview,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

export const wordpressConnectionQuery = (shopId: string) =>
  queryOptions({
    queryKey: ['shops', shopId, 'wordpress'],
    queryFn: () => api<WordPressConnectionAnswer>(`/shops/${shopId}/wordpress`),
  });

/** Connects the shop or changes its connection (empty keys: kept). */
export async function saveWordPressConnection(
  shopId: string,
  input: WordPressConnectionInputData,
): Promise<WordPressConnection> {
  const connection = await api<WordPressConnection>(
    `/shops/${shopId}/wordpress`,
    { method: 'PUT', body: input },
  );
  queryClient.setQueryData(wordpressConnectionQuery(shopId).queryKey, {
    connection,
  });
  return connection;
}

export async function removeWordPressConnection(shopId: string) {
  await api<void>(`/shops/${shopId}/wordpress`, { method: 'DELETE' });
  queryClient.setQueryData(wordpressConnectionQuery(shopId).queryKey, {
    connection: null,
  });
}

/** Reads the site with the saved keys; changes nothing there. */
export function testWordPressConnection(
  shopId: string,
): Promise<WordPressConnectionTest> {
  return api<WordPressConnectionTest>(`/shops/${shopId}/wordpress/test`, {
    method: 'POST',
  });
}

/**
 * How the shop's products and categories would take over WooCommerce's.
 * Always read afresh (WooCommerce changes outside this admin).
 */
export const wordpressPreviewQuery = (shopId: string) =>
  queryOptions({
    queryKey: ['shops', shopId, 'wordpress', 'preview'],
    queryFn: () => api<WordPressPreview>(`/shops/${shopId}/wordpress/preview`),
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
  });

/** What sending the shop's categories would do there. Always read afresh. */
export const wordpressCategorySendQuery = (shopId: string) =>
  queryOptions({
    queryKey: ['shops', shopId, 'wordpress', 'categories', 'send'],
    queryFn: () =>
      api<WordPressCategorySendPreview>(
        `/shops/${shopId}/wordpress/categories/send`,
      ),
    staleTime: 0,
    gcTime: 60_000,
    retry: false,
  });

/** Sends the categories as the preview with this fingerprint showed. */
export async function sendWordPressCategories(
  shopId: string,
  fingerprint: string,
): Promise<WordPressCategorySendResult> {
  try {
    return await api<WordPressCategorySendResult>(
      `/shops/${shopId}/wordpress/categories/send`,
      { method: 'POST', body: { fingerprint } },
    );
  } finally {
    // Whatever happened, what a send would do now has changed.
    await queryClient.invalidateQueries({
      queryKey: wordpressCategorySendQuery(shopId).queryKey,
    });
  }
}
