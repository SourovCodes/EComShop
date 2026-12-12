import type {
  KontorManufacturerPreview,
  KontorManufacturerPreviewAnswer,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import {
  CloudDownloadIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatQuantity } from '@/lib/format';
import {
  kontorManufacturersQuery,
  syncManufacturersFromKontor,
} from '@/lib/manufacturers';

/**
 * Kontor's manufacturers, each marked with what a sync would do here, and
 * Sync to do exactly that.
 */
export function KontorManufacturersPreview() {
  const query = useQuery(kontorManufacturersQuery());

  if (query.isPending) {
    return (
      <div className="space-y-2 px-4" aria-busy="true">
        <p className="text-sm text-muted-foreground">Asking Kontor…</p>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-6 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="space-y-3 px-4">
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(query.error)}
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          <RefreshCwIcon />
          Try again
        </Button>
      </div>
    );
  }
  return (
    <Plan
      plan={query.data}
      refreshing={query.isFetching}
      onRefresh={() => void query.refetch()}
    />
  );
}

/** What a sync would change; kept ones already marked aren't a change. */
function manufacturerChanges(plan: KontorManufacturerPreviewAnswer) {
  const { counts } = plan;
  const newlyKept = plan.removed.filter(
    (each) => !each.deletable && !each.alreadyKept,
  ).length;
  const summary = [
    counts.new && `${counts.new} new`,
    counts.renamed && `${counts.renamed} renamed`,
    counts.returned && `${counts.returned} back in Kontor`,
    counts.deleted && `${counts.deleted} to delete`,
    newlyKept && `${newlyKept} to keep (used or with a picture)`,
  ].filter((part): part is string => Boolean(part));
  return {
    changes:
      counts.new +
      counts.renamed +
      counts.returned +
      counts.deleted +
      newlyKept,
    summary,
  };
}

function Plan({
  plan,
  refreshing,
  onRefresh,
}: {
  plan: KontorManufacturerPreviewAnswer;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const { changes, summary } = manufacturerChanges(plan);

  function sync() {
    if (
      !window.confirm(
        `Sync manufacturers from Kontor? ${summary.join(', ')}. This can’t be undone.`,
      )
    ) {
      return;
    }
    setSyncing(true);
    setSyncError(null);
    syncManufacturersFromKontor(plan.fingerprint)
      .then(({ counts }) => {
        const done = [
          counts.new && `${counts.new} added`,
          counts.renamed && `${counts.renamed} renamed`,
          counts.returned && `${counts.returned} back`,
          counts.deleted && `${counts.deleted} deleted`,
        ].filter(Boolean);
        toast.success(
          done.length > 0
            ? `Synced manufacturers from Kontor: ${done.join(', ')}`
            : 'Manufacturers are in sync with Kontor',
        );
      })
      .catch((error: unknown) => setSyncError(errorMessage(error)))
      .finally(() => setSyncing(false));
  }

  return (
    <div className="space-y-4 px-4 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-sm">
          <p>
            {formatQuantity(
              plan.manufacturers.length,
              'manufacturer',
              'manufacturers',
            )}{' '}
            in Kontor.
          </p>
          <p className="text-muted-foreground">
            {changes === 0
              ? 'Nothing to sync.'
              : `A sync would make: ${summary.join(', ')}.`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={refreshing || syncing}
            onClick={onRefresh}
          >
            <RefreshCwIcon
              className={refreshing ? 'animate-spin' : undefined}
            />
            Refresh
          </Button>
          <Button
            size="sm"
            disabled={changes === 0 || refreshing || syncing}
            onClick={sync}
          >
            <CloudDownloadIcon />
            {syncing ? 'Syncing…' : 'Sync'}
          </Button>
        </div>
      </div>

      {syncError && (
        <p role="alert" className="text-sm text-destructive">
          {syncError}
        </p>
      )}

      {plan.warnings.length > 0 && (
        <div className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          {plan.warnings.map((warning) => (
            <p key={warning} className="flex gap-2">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              {warning}
            </p>
          ))}
        </div>
      )}

      {plan.removed.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">No longer in Kontor</h3>
          <ul className="rounded-md border text-sm">
            {plan.removed.map((each) => (
              <li
                key={each.manufacturerId}
                className="flex items-center justify-between gap-2 border-b px-3 py-1.5 last:border-b-0"
              >
                <span className="truncate" title={`Kontor ID ${each.kontorId}`}>
                  {each.name}
                </span>
                {each.deletable ? (
                  <Badge variant="destructive">Delete</Badge>
                ) : (
                  <Badge variant="outline">
                    Keep,{' '}
                    {each.productCount > 0 || !each.hasImage
                      ? formatQuantity(each.productCount, 'product')
                      : 'has a picture'}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.manufacturers.length > 0 && (
        <ul
          className="rounded-md border text-sm"
          aria-label="Kontor's manufacturers"
        >
          {plan.manufacturers.map((each) => (
            <Row key={each.kontorId} manufacturer={each} />
          ))}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        Manufacturers come from Kontor only. One Kontor no longer has is deleted
        when no product has it; otherwise it stays, marked “Not in Kontor”,
        until it’s unused.
      </p>
    </div>
  );
}

function Row({ manufacturer }: { manufacturer: KontorManufacturerPreview }) {
  return (
    <li className="flex items-center gap-2 border-b px-3 py-1.5 last:border-b-0">
      <span className="min-w-0 flex-1 truncate">
        {manufacturer.name}
        {manufacturer.renamedFrom !== null && (
          <span className="ml-2 text-muted-foreground line-through">
            {manufacturer.renamedFrom}
          </span>
        )}
      </span>
      <span className="font-mono text-xs text-muted-foreground">
        {manufacturer.kontorId}
      </span>
      {manufacturer.manufacturerId === null && <Badge>New</Badge>}
      {manufacturer.renamedFrom !== null && (
        <Badge variant="secondary">Renamed</Badge>
      )}
      {manufacturer.returned && <Badge variant="secondary">Back</Badge>}
    </li>
  );
}
