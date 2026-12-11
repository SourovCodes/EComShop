import type {
  KontorCategoryPreview,
  KontorCategoryPreviewAnswer,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import {
  CircleXIcon,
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
import { KontorShopName } from '@/components/shops/kontor-shop-name';
import { kontorPreviewQuery, syncFromKontor } from '@/lib/categories';
import { formatQuantity } from '@/lib/format';

/**
 * Kontor's category tree for a shop, each category marked with what a sync
 * would do here, and Sync to do it. `locked` while the tree has unsaved moves.
 */
export function KontorPreview({
  shopId,
  shopName,
  locked,
  onSyncingChange,
}: {
  shopId: string;
  shopName: string;
  locked: boolean;
  /** Told when a sync starts and ends, so the page can lock the tree. */
  onSyncingChange: (syncing: boolean) => void;
}) {
  const query = useQuery(kontorPreviewQuery(shopId));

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
      shopId={shopId}
      shopName={shopName}
      locked={locked}
      onSyncingChange={onSyncingChange}
      plan={query.data}
      refreshing={query.isFetching}
      onRefresh={() => void query.refetch()}
    />
  );
}

function Plan({
  shopId,
  shopName,
  locked,
  onSyncingChange,
  plan,
  refreshing,
  onRefresh,
}: {
  shopId: string;
  shopName: string;
  locked: boolean;
  onSyncingChange: (syncing: boolean) => void;
  plan: KontorCategoryPreviewAnswer;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const { counts } = plan;
  // Kept ones stay as they are: listed, but nothing for a sync to do.
  const changes = counts.new + counts.renamed + counts.moved + counts.deleted;
  const summary = [
    counts.new && `${counts.new} new`,
    counts.renamed && `${counts.renamed} renamed`,
    counts.moved && `${counts.moved} moved`,
    counts.deleted && `${counts.deleted} to delete`,
  ].filter(Boolean);
  const blocked = plan.blockers.length > 0;

  function sync() {
    if (
      !window.confirm(
        `Sync ${shopName} from Kontor? ${summary.join(', ')}. This can’t be undone.`,
      )
    ) {
      return;
    }
    setSyncing(true);
    onSyncingChange(true);
    setSyncError(null);
    syncFromKontor(shopId, plan.fingerprint)
      .then((result) => {
        const done = [
          result.counts.new && `${result.counts.new} added`,
          result.counts.renamed && `${result.counts.renamed} renamed`,
          result.counts.moved && `${result.counts.moved} moved`,
          result.counts.deleted && `${result.counts.deleted} deleted`,
        ].filter(Boolean);
        toast.success(
          done.length > 0
            ? `Synced from Kontor: ${done.join(', ')}`
            : 'Already in sync with Kontor',
        );
      })
      .catch((error: unknown) => setSyncError(errorMessage(error)))
      .finally(() => {
        setSyncing(false);
        onSyncingChange(false);
      });
  }

  return (
    <div className="space-y-4 px-4 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-sm">
          <p>
            {formatQuantity(plan.categories.length, 'category', 'categories')}{' '}
            in Kontor shop <KontorShopName id={plan.kontorShopId} />.
          </p>
          <p className="text-muted-foreground">
            {changes === 0
              ? 'Nothing to sync.'
              : `A sync would make: ${summary.join(', ')}.`}
            {counts.kept > 0 &&
              ` ${formatQuantity(counts.kept, 'category', 'categories')} removed in Kontor ${counts.kept === 1 ? 'stays' : 'stay'}: not empty here.`}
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
            disabled={
              changes === 0 || blocked || locked || refreshing || syncing
            }
            onClick={sync}
          >
            <CloudDownloadIcon />
            {syncing ? 'Syncing…' : 'Sync'}
          </Button>
        </div>
      </div>

      {locked && changes > 0 && (
        <p className="text-sm text-muted-foreground">
          Save or discard the tree’s unsaved moves to sync.
        </p>
      )}
      {syncError && (
        <p role="alert" className="text-sm text-destructive">
          {syncError}
        </p>
      )}
      {blocked && (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {plan.blockers.map((blocker) => (
            <p key={blocker} className="flex gap-2">
              <CircleXIcon className="mt-0.5 size-4 shrink-0" />
              {blocker}
            </p>
          ))}
        </div>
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

      {plan.categories.length > 0 && (
        <ul
          className="rounded-md border text-sm"
          aria-label="Kontor's categories"
        >
          {plan.categories.map((category) => (
            <Row key={category.kontorId} category={category} />
          ))}
        </ul>
      )}

      {plan.removed.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">No longer in Kontor</h3>
          <ul className="rounded-md border text-sm">
            {plan.removed.map((category) => (
              <li
                key={category.categoryId}
                className="flex items-center justify-between gap-2 border-b px-3 py-1.5 last:border-b-0"
              >
                <span className="truncate">{category.name}</span>
                {category.deletable ? (
                  <Badge variant="destructive">Delete</Badge>
                ) : (
                  <Badge
                    variant="outline"
                    title="Products or categories made here are still in it"
                  >
                    Keep, not empty
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Categories made here, without a Kontor ID, are left alone. New ones are
        added active, after their siblings; renamed ones keep their slugs.
      </p>
    </div>
  );
}

function Row({ category }: { category: KontorCategoryPreview }) {
  const isNew = category.categoryId === null;
  return (
    <li
      className="flex items-center gap-2 border-b py-1.5 pr-3 last:border-b-0"
      style={{ paddingLeft: `${0.75 + category.depth * 1.25}rem` }}
    >
      <span className="min-w-0 flex-1 truncate" title={category.kontorId}>
        {category.name}
        {category.renamedFrom !== null && (
          <span className="ml-2 text-muted-foreground line-through">
            {category.renamedFrom}
          </span>
        )}
      </span>
      {isNew && <Badge>New</Badge>}
      {category.renamedFrom !== null && (
        <Badge variant="secondary">Renamed</Badge>
      )}
      {category.moved && (
        <Badge
          variant="secondary"
          title={`Now ${category.movedFrom ? `under ${category.movedFrom}` : 'on the top level'}`}
        >
          Moved
        </Badge>
      )}
    </li>
  );
}
