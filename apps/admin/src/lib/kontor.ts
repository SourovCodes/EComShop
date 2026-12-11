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

/**
 * The Kontor shop with this ID, if Kontor has it. IDs are UUIDs, so case
 * doesn't matter (one typed by hand may be in upper case).
 */
export function findKontorShop(
  list: KontorShopList | undefined,
  id: string | null | undefined,
): KontorShop | undefined {
  if (!id) return undefined;
  const wanted = id.toLowerCase();
  return list?.shops.find((shop) => shop.id.toLowerCase() === wanted);
}

/** A choice in the shop form's picker; `missing`: Kontor doesn't list it. */
export type KontorShopChoice = KontorShop & { missing?: boolean };

/**
 * The picker's choices and the chosen one for a saved ID (empty: none).
 * A saved ID that Kontor doesn't list comes first, marked missing, so the
 * form keeps it until someone picks another or clears it.
 */
export function kontorShopChoices(
  list: KontorShopList,
  value: string,
): {
  choices: KontorShopChoice[];
  selected: KontorShopChoice | null;
  missing: boolean;
} {
  const known = findKontorShop(list, value);
  if (known || !value) {
    return { choices: list.shops, selected: known ?? null, missing: false };
  }
  const saved = { id: value, name: value, missing: true };
  return { choices: [saved, ...list.shops], selected: saved, missing: true };
}
