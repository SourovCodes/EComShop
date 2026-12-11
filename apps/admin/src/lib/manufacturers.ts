// Manufacturers: imported from Kontor (the CRM) only; read here, never
// edited. A sync shows a preview first and applies exactly that.
import type {
  KontorManufacturerPreviewAnswer,
  KontorManufacturerSyncResult,
  Manufacturer,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

/** Every manufacturer by name, with how many products have it. */
export const manufacturersQuery = () =>
  queryOptions({
    queryKey: ['manufacturers'],
    queryFn: () => api<Manufacturer[]>('/manufacturers'),
  });

/** Kontor's manufacturers and what a sync would change; never cached. */
export const kontorManufacturersQuery = () =>
  queryOptions({
    queryKey: ['kontor', 'manufacturers'],
    queryFn: () =>
      api<KontorManufacturerPreviewAnswer>('/kontor/manufacturers'),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

/**
 * Applies the preview with this fingerprint. Afterwards the manufacturers,
 * the preview and the product lists (which show names) are read again.
 */
export async function syncManufacturersFromKontor(
  fingerprint: string,
): Promise<KontorManufacturerSyncResult> {
  try {
    return await api<KontorManufacturerSyncResult>(
      '/kontor/manufacturers/sync',
      { method: 'POST', body: { fingerprint } },
    );
  } finally {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['manufacturers'] }),
      queryClient.invalidateQueries({ queryKey: ['kontor', 'manufacturers'] }),
      queryClient.invalidateQueries({ queryKey: ['products', 'list'] }),
    ]);
  }
}
