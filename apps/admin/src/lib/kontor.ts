// Kontor (the CRM): its list of shops, to link ours to and show by name.
import type { KontorShop, KontorShopList } from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

/**
 * Kontor's shops by name. The API keeps them an hour; here they count as
 * fresh for 5 minutes. A failure (Kontor down, no key) isn't retried: it
 * won't change in a second, and the pages that show it offer Try again.
 */
export const kontorShopsQuery = () =>
  queryOptions({
    queryKey: ['kontor', 'shops'],
    queryFn: () => api<KontorShopList>('/kontor/shops'),
    staleTime: 5 * 60_000,
    retry: false,
  });

/** Reads Kontor's shops again now, past the API's hour. */
export async function refreshKontorShops(): Promise<KontorShopList> {
  const list = await api<KontorShopList>('/kontor/shops?refresh=true');
  queryClient.setQueryData(kontorShopsQuery().queryKey, list);
  return list;
}

/** The Kontor shop with this ID, if Kontor has it. */
export function findKontorShop(
  list: KontorShopList | undefined,
  id: string | null | undefined,
): KontorShop | undefined {
  return id ? list?.shops.find((shop) => shop.id === id) : undefined;
}
