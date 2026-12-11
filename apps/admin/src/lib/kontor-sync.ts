// The Kontor product sync: runs in the API's background, one at a time.
// The page polls the running one for its progress.
import type {
  KontorImageLeftOut,
  KontorSettings,
  KontorSettingsAnswer,
  KontorSyncKind,
  KontorSyncRun,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

/** How far the browser's clock is ahead of the API's, in ms. */
let clockOffset = 0;

/** Notes the API's clock from a run it just sent. */
function noteClock(run: KontorSyncRun | null) {
  if (run) clockOffset = Date.now() - new Date(run.serverTime).getTime();
}

/**
 * The API's time now (the browser's clock corrected by the last answer),
 * so times the API stamped count right even when the browser's clock is off.
 */
export function serverNow(): string {
  return new Date(Date.now() - clockOffset).toISOString();
}

/** The latest runs, newest first. */
export const kontorSyncRunsQuery = () =>
  queryOptions({
    queryKey: ['kontor-sync', 'runs'],
    queryFn: () => api<KontorSyncRun[]>('/kontor/products/runs'),
    staleTime: 0,
  });

/**
 * The running sync (null when none): read every 2 s while one runs, and
 * every 30 s otherwise, so an automatic one shows up.
 */
export const kontorSyncCurrentQuery = () =>
  queryOptions({
    queryKey: ['kontor-sync', 'current'],
    queryFn: async () => {
      const { run } = await api<{ run: KontorSyncRun | null }>(
        '/kontor/products/runs/current',
      );
      noteClock(run);
      return run;
    },
    staleTime: 0,
    refetchInterval: (query) => (query.state.data ? 2000 : 30_000),
  });

/**
 * Kontor images a sync can never take as they are (too large, SVG, gone
 * from Kontor's server…), left out until they're fixed in Kontor. Under
 * `kontor-sync`, so it's read again when a run ends.
 */
export const kontorImagesLeftOutQuery = () =>
  queryOptions({
    queryKey: ['kontor-sync', 'images-left-out'],
    queryFn: () =>
      api<KontorImageLeftOut[]>('/kontor/products/images-left-out'),
  });

export const kontorSettingsQuery = () =>
  queryOptions({
    queryKey: ['kontor-sync', 'settings'],
    queryFn: () => api<KontorSettingsAnswer>('/kontor/settings'),
  });

export async function startKontorSync(
  kind: KontorSyncKind,
): Promise<KontorSyncRun> {
  const run = await api<KontorSyncRun>('/kontor/products/runs', {
    method: 'POST',
    body: { kind },
  });
  noteClock(run);
  queryClient.setQueryData(kontorSyncCurrentQuery().queryKey, run);
  await queryClient.invalidateQueries({ queryKey: ['kontor-sync', 'runs'] });
  return run;
}

export async function stopKontorSync(): Promise<void> {
  await api('/kontor/products/runs/current/stop', { method: 'POST' });
}

export async function saveKontorSettings(
  settings: KontorSettings,
): Promise<KontorSettingsAnswer> {
  const answer = await api<KontorSettingsAnswer>('/kontor/settings', {
    method: 'PUT',
    body: settings,
  });
  queryClient.setQueryData(kontorSettingsQuery().queryKey, answer);
  return answer;
}

/** After a run ends: what it changed shows everywhere. */
export async function kontorSyncEnded(): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['kontor-sync'] }),
    queryClient.invalidateQueries({ queryKey: ['products'] }),
    queryClient.invalidateQueries({ queryKey: ['manufacturers'] }),
    queryClient.invalidateQueries({ queryKey: ['categories'] }),
  ]);
}
