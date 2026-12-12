import type {
  WordPressCategorySendItem,
  WordPressCategorySendPreview,
  WordPressCategorySendResult,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCount, formatDateTime } from '@/lib/format';
import {
  sendWordPressCategories,
  wordpressCategorySendQuery,
} from '@/lib/wordpress';

/**
 * A side panel showing what sending the shop's categories to its WordPress
 * shop would do, and Send to do exactly that.
 */
export function WordPressCategorySendSheet({
  shopId,
  open,
  onOpenChange,
}: {
  shopId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Send categories</SheetTitle>
          <SheetDescription>
            What sending this shop’s categories to its WordPress shop would do.
            Categories sent before follow their changes here; the others are
            found there by their names, or created. Inactive ones aren’t sent,
            and WooCommerce’s own categories are left alone.
          </SheetDescription>
        </SheetHeader>
        {/* Mounted only while open, so each opening reads WooCommerce again. */}
        {open && <SendBody shopId={shopId} />}
      </SheetContent>
    </Sheet>
  );
}

function SendBody({ shopId }: { shopId: string }) {
  const query = useQuery(wordpressCategorySendQuery(shopId));
  const [result, setResult] = useState<WordPressCategorySendResult>();
  const [sendError, setSendError] = useState<string>();
  const [sending, setSending] = useState(false);

  if (query.isPending) {
    return (
      <div className="space-y-2 px-4" aria-busy="true">
        <p className="text-sm text-muted-foreground">
          Reading WooCommerce’s categories…
        </p>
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

  const preview = query.data;
  const { counts } = preview;
  const changes = counts.create + counts.update + counts.link + counts.delete;
  // Links to categories deleted in WooCommerce: a send only forgets them.
  const work = changes + preview.forgotten;

  const send = async () => {
    const parts = [
      counts.create && `create ${formatCount(counts.create)}`,
      counts.update && `change ${formatCount(counts.update)}`,
      counts.link && `link ${formatCount(counts.link)}`,
      counts.delete &&
        `delete ${formatCount(counts.delete)} (their products there are only taken out of them)`,
    ].filter(Boolean);
    const what = parts.length
      ? `This will ${parts.join(', ')} in WooCommerce.`
      : 'Nothing changes in WooCommerce: categories deleted there are only forgotten here.';
    if (!window.confirm(`Send the categories to the WordPress shop? ${what}`)) {
      return;
    }
    setSending(true);
    setSendError(undefined);
    setResult(undefined);
    try {
      const sent = await sendWordPressCategories(shopId, preview.fingerprint);
      setResult(sent);
      if (sent.stopped || sent.problems.length) {
        toast.warning('Categories partly sent');
      } else {
        toast.success('Categories sent');
      }
    } catch (error) {
      setSendError(errorMessage(error));
    }
    setSending(false);
  };

  return (
    <div className="space-y-4 px-4 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Read {formatDateTime(new Date(query.dataUpdatedAt))}</span>
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetching || sending}
          onClick={() => void query.refetch()}
        >
          <RefreshCwIcon
            className={query.isFetching ? 'animate-spin' : undefined}
          />
          {query.isFetching ? 'Reading…' : 'Read again'}
        </Button>
      </div>

      {preview.writeAccess === 'off' && (
        <Notice tone="warning">
          Sending is off here: only the live server (WORDPRESS_WRITES=on) or a
          .local test site may receive changes. This shows what a send would do.
        </Notice>
      )}
      {preview.blockers.map((blocker) => (
        <Notice key={blocker} tone="error">
          {blocker}
        </Notice>
      ))}
      {preview.warnings.map((warning) => (
        <Notice key={warning} tone="warning">
          {warning}
        </Notice>
      ))}
      {sendError && <Notice tone="error">{sendError}</Notice>}
      {result && <SendResult result={result} />}

      <Counts preview={preview} />

      <ul className="space-y-1 text-sm">
        {preview.items.map((item) => (
          <ItemRow key={item.id ?? `woo-${item.wooId}`} item={item} />
        ))}
        {preview.items.length === 0 && (
          <li className="text-muted-foreground">
            This shop has no categories.
          </li>
        )}
      </ul>

      {preview.leftAlone.total > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {formatCount(preview.leftAlone.total)} WooCommerce{' '}
            {preview.leftAlone.total === 1 ? 'category' : 'categories'} we never
            sent, left alone
          </summary>
          <ul className="mt-2 space-y-1 pl-4">
            {preview.leftAlone.items.map((category) => (
              <li key={category.wooId}>{category.path.join(' › ')}</li>
            ))}
            {preview.leftAlone.total > preview.leftAlone.items.length && (
              <li className="text-muted-foreground">
                The first {formatCount(preview.leftAlone.items.length)} are
                shown.
              </li>
            )}
          </ul>
        </details>
      )}

      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-background pt-3">
        <Button
          disabled={
            sending ||
            query.isFetching ||
            work === 0 ||
            preview.blockers.length > 0 ||
            preview.writeAccess === 'off'
          }
          onClick={() => void send()}
        >
          <CloudUploadIcon />
          {sending ? 'Sending…' : 'Send'}
        </Button>
        <span className="text-sm text-muted-foreground">
          {work === 0
            ? 'Nothing to send: WooCommerce is up to date.'
            : changes === 0
              ? `${formatCount(preview.forgotten)} sent before ${preview.forgotten === 1 ? 'was' : 'were'} deleted in WooCommerce: sending forgets ${preview.forgotten === 1 ? 'it' : 'them'} here.`
              : null}
        </span>
      </div>
    </div>
  );
}

function Counts({ preview }: { preview: WordPressCategorySendPreview }) {
  const { counts } = preview;
  const parts: Array<[string, number]> = [
    ['New', counts.create],
    ['Changed', counts.update],
    ['Linked', counts.link],
    ['Up to date', counts.unchanged],
    ['Deleted there', counts.delete],
    ['Inactive, not sent', counts.skip],
  ];
  return (
    <p className="flex flex-wrap gap-2 text-sm">
      {parts
        .filter(([, count]) => count > 0)
        .map(([label, count]) => (
          <Badge key={label} variant="secondary">
            {label}: {formatCount(count)}
          </Badge>
        ))}
    </p>
  );
}

function ItemRow({ item }: { item: WordPressCategorySendItem }) {
  // One deleted here shows its whole path, unindented.
  const depth = item.id === null ? 0 : item.path.length - 1;
  const name = item.path.at(-1);
  return (
    <li
      className="flex flex-wrap items-center gap-2"
      style={{ paddingLeft: `${depth * 1.25}rem` }}
    >
      <span
        className={
          item.action === 'delete'
            ? 'text-destructive line-through'
            : item.action === 'skip' || item.action === 'unchanged'
              ? 'text-muted-foreground'
              : undefined
        }
      >
        {item.action === 'delete' && item.id === null
          ? item.path.join(' › ')
          : name}
      </span>
      {item.action === 'create' && <Badge>New</Badge>}
      {item.action === 'link' && <Badge variant="outline">Linked</Badge>}
      {item.action === 'skip' && (
        <Badge variant="outline">Inactive: not sent</Badge>
      )}
      {item.action === 'delete' && (
        <Badge variant="destructive">
          {item.id === null
            ? 'Deleted here: delete there'
            : 'Inactive: delete there'}
        </Badge>
      )}
      {item.changes?.renamedFrom !== null &&
        item.changes?.renamedFrom !== undefined && (
          <Badge variant="outline">
            Renamed from “{item.changes.renamedFrom}”
          </Badge>
        )}
      {item.changes?.moved && <Badge variant="outline">Moved</Badge>}
      {item.changes?.reordered && <Badge variant="outline">Order</Badge>}
      {item.changes?.picture && <Badge variant="outline">Picture</Badge>}
    </li>
  );
}

function SendResult({ result }: { result: WordPressCategorySendResult }) {
  return (
    <div className="space-y-2">
      <Notice
        tone={result.stopped || result.problems.length ? 'warning' : 'ok'}
      >
        Sent: {formatCount(result.created)} created,{' '}
        {formatCount(result.updated)} changed, {formatCount(result.linked)}{' '}
        linked, {formatCount(result.deleted)} deleted.
        {result.stopped && <> {result.stopped}</>}
      </Notice>
      {result.problems.length > 0 && (
        <ul className="space-y-1 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {result.problems.map((problem) => (
            <li key={`${problem.path.join('/')}:${problem.message}`}>
              {problem.path.join(' › ')}: {problem.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: 'ok' | 'warning' | 'error';
  children: React.ReactNode;
}) {
  const styles = {
    ok: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100',
    warning:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100',
    error: 'border-destructive/30 bg-destructive/5 text-destructive',
  }[tone];
  const Icon = tone === 'error' ? CircleXIcon : TriangleAlertIcon;
  return (
    <p
      role={tone === 'error' ? 'alert' : undefined}
      className={`flex items-start gap-2 rounded-md border p-3 text-sm ${styles}`}
    >
      {tone !== 'ok' && <Icon className="mt-0.5 size-4 shrink-0" />}
      <span>{children}</span>
    </p>
  );
}
