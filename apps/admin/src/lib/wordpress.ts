// A shop's WordPress (WooCommerce) site: connecting it, testing it and
// previewing the takeover.
import type {
  WordPressConnection,
  WordPressConnectionAnswer,
  WordPressConnectionInputData,
  WordPressConnectionTest,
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
