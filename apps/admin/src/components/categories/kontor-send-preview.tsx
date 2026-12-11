import type {
  KontorSendCategory,
  KontorSendPreviewAnswer,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import {
  CircleXIcon,
  CloudUploadIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { KontorShopName } from '@/components/shops/kontor-shop-name';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { kontorSendPreviewQuery, sendToKontor } from '@/lib/categories';
import { formatQuantity } from '@/lib/format';

/**
 * What sending this shop's tree to Kontor would change there, and Send to
 * do it: Kontor's tree for the shop becomes exactly this one. `locked`
 * while the tree has unsaved moves.
 */
export function KontorSendPreview({
  shopId,
  shopName,
  locked,
  onSendingChange,
}: {
  shopId: string;
  shopName: string;
  locked: boolean;
  /** Told when a send starts and ends, so the page can lock the tree. */
  onSendingChange: (sending: boolean) => void;
}) {
  const query = useQuery(kontorSendPreviewQuery(shopId));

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
      onSendingChange={onSendingChange}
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
  onSendingChange,
  plan,
  refreshing,
  onRefresh,
}: {
  shopId: string;
  shopName: string;
  locked: boolean;
  onSendingChange: (sending: boolean) => void;
  plan: KontorSendPreviewAnswer;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [mismatches, setMismatches] = useState<string[]>([]);
  const { counts } = plan;
  const changes = counts.new + counts.renamed + counts.moved + counts.deleted;
  const summary = [
    counts.new && `${counts.new} new`,
    counts.renamed && `${counts.renamed} renamed`,
    counts.moved && `${counts.moved} moved`,
    counts.deleted && `${counts.deleted} deleted`,
  ].filter(Boolean);
  const blocked = plan.blockers.length > 0;

  function send() {
    const deleting =
      counts.deleted > 0
        ? ` ${formatQuantity(counts.deleted, 'category', 'categories')} will be deleted in Kontor, and may lose their products there.`
        : '';
    if (
      !window.confirm(
        `Send ${shopName}’s categories to Kontor? Kontor’s tree for this shop becomes exactly this one: ${summary.join(', ')}.${deleting}`,
      )
    ) {
      return;
    }
    setSending(true);
    onSendingChange(true);
    setSendError(null);
    setMismatches([]);
    sendToKontor(shopId, plan.fingerprint)
      .then((result) => {
        setMismatches(result.mismatches);
        if (result.mismatches.length > 0) {
          toast.warning('Sent, but Kontor’s tree differs: see the panel');
        } else toast.success(`Sent to Kontor: ${summary.join(', ')}`);
      })
      .catch((error: unknown) => setSendError(errorMessage(error)))
      .finally(() => {
        setSending(false);
        onSendingChange(false);
      });
  }

  return (
    <div className="space-y-4 px-4 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-sm">
          <p>
            {formatQuantity(plan.categories.length, 'category', 'categories')}{' '}
            to Kontor shop <KontorShopName id={plan.kontorShopId} />.
          </p>
          <p className="text-muted-foreground">
            {changes === 0
              ? 'Kontor already has this tree.'
              : `Kontor would get: ${summary.join(', ')}.`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={refreshing || sending}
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
              !plan.canSend ||
              changes === 0 ||
              blocked ||
              locked ||
              refreshing ||
              sending
            }
            onClick={send}
          >
            <CloudUploadIcon />
            {sending ? 'Sending…' : 'Send'}
          </Button>
        </div>
      </div>

      {!plan.canSend && (
        <p className="text-sm text-muted-foreground">
          Sending is turned off here: only the live admin writes to Kontor (with
          KONTOR_WRITES=on). This preview reads Kontor as it is.
        </p>
      )}
      {locked && changes > 0 && (
        <p className="text-sm text-muted-foreground">
          Save or discard the tree’s unsaved moves to send.
        </p>
      )}
      {sendError && (
        <p role="alert" className="text-sm text-destructive">
          {sendError}
        </p>
      )}
      {mismatches.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
        >
          <p className="font-medium">Kontor’s tree, read back, differs:</p>
          {mismatches.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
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

      {plan.deleted.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium text-destructive">
            Deleted in Kontor (not in {shopName} here)
          </h3>
          <ul className="rounded-md border border-destructive/40 text-sm">
            {plan.deleted.map((category) => (
              <li
                key={category.kontorId}
                className="flex items-center justify-between gap-2 border-b px-3 py-1.5 last:border-b-0"
                title={category.kontorId}
              >
                <span className="truncate">{category.name}</span>
                <Badge variant="destructive">Delete</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      {plan.categories.length > 0 && (
        <ul
          className="rounded-md border text-sm"
          aria-label="Categories sent to Kontor"
        >
          {plan.categories.map((category) => (
            <Row key={category.categoryId} category={category} />
          ))}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        Every category of this shop is sent, inactive ones too; Kontor has no
        order or slugs. Categories made here go to Kontor under their own ID. A
        copy of Kontor’s tree is kept before each send.
      </p>
    </div>
  );
}

function Row({ category }: { category: KontorSendCategory }) {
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
      {category.change === 'new' && <Badge>New</Badge>}
      {category.renamedFrom !== null && (
        <Badge variant="secondary">Renamed</Badge>
      )}
      {category.change === 'moved' && (
        <Badge
          variant="secondary"
          title={`In Kontor now ${category.movedFrom ? `under ${category.movedFrom}` : 'on the top level'}`}
        >
          Moved
        </Badge>
      )}
    </li>
  );
}
