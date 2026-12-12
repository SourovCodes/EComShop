import type {
  WordPressProductRun,
  WordPressProductSendKind,
  WordPressWriteAccess,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import { CircleStopIcon, CloudUploadIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { Button } from '@/components/ui/button';
import { formatCount, formatDateTime } from '@/lib/format';
import { queryClient } from '@/lib/query-client';
import {
  startWordPressProductRun,
  stopWordPressProductRun,
  wordpressProductCurrentQuery,
  wordpressProductRunsQuery,
} from '@/lib/wordpress';

const STATUS: Record<WordPressProductRun['status'], string> = {
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
  interrupted: 'Interrupted (the API restarted)',
};

/**
 * Sending the shop's products to its WordPress site: Send changes or Send
 * all start a background run in the API, its progress while it runs, and
 * the last run's report.
 */
export function WordPressProductSend({
  shopId,
  writeAccess,
  disabled,
}: {
  shopId: string;
  writeAccess: WordPressWriteAccess;
  /** The form has unsaved changes: sends use what's saved. */
  disabled: boolean;
}) {
  const current = useQuery(wordpressProductCurrentQuery(shopId));
  const runs = useQuery(wordpressProductRunsQuery(shopId));
  const [error, setError] = useState<string>();
  const [starting, setStarting] = useState(false);
  const run = current.data ?? null;

  // When a run ends: read the runs again and say how it ended.
  const was = useRef<string | null>(null);
  useEffect(() => {
    const id = run?.id ?? null;
    if (was.current && !id) {
      void queryClient
        .fetchQuery(wordpressProductRunsQuery(shopId))
        .then(([last]) => {
          if (last?.status === 'done') toast.success('Products sent');
          else if (last)
            toast.warning(`Product send ${STATUS[last.status].toLowerCase()}`);
        });
    }
    was.current = id;
  }, [run?.id, shopId]);

  const start = async (kind: WordPressProductSendKind) => {
    const what =
      kind === 'full'
        ? 'Send every product to the WordPress shop? Each one there is overwritten from here (WooCommerce products with the same SKU are taken over; inactive ones become private).'
        : 'Send the products changed since they were last sent? Products never sent go too (WooCommerce products with the same SKU are taken over).';
    if (!window.confirm(what)) return;
    setStarting(true);
    setError(undefined);
    try {
      await startWordPressProductRun(shopId, kind);
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setStarting(false);
  };

  const stop = async () => {
    try {
      await stopWordPressProductRun(shopId);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const last = runs.data?.find((r) => r.status !== 'running');
  const off = writeAccess === 'off';

  return (
    <section className="space-y-3 border-t pt-4">
      <div>
        <h3 className="text-sm font-medium">Products</h3>
        <p className="text-sm text-muted-foreground">
          Sends every product with this shop’s title, descriptions, price,
          stock, categories and pictures. Prices go as they are (B2C with VAT,
          B2B and Edu without). Send the categories first.
        </p>
      </div>

      {run ? (
        <RunProgress run={run} onStop={() => void stop()} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={off || disabled || starting || current.isPending}
            title={
              off
                ? 'Sending is off here'
                : disabled
                  ? 'Save first: it uses what’s saved'
                  : undefined
            }
            onClick={() => void start('changes')}
          >
            <CloudUploadIcon />
            Send changes
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={off || disabled || starting || current.isPending}
            onClick={() => void start('full')}
          >
            Send all
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {last && <RunReport run={last} />}
    </section>
  );
}

function RunProgress({
  run,
  onStop,
}: {
  run: WordPressProductRun;
  onStop: () => void;
}) {
  const percent = run.total ? Math.round((run.done / run.total) * 100) : 0;
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <span>
          {run.phase === 'reading'
            ? 'Reading WooCommerce’s products…'
            : `Sending products: ${formatCount(run.done)} of ${formatCount(run.total)}`}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={onStop}>
          <CircleStopIcon />
          Stop
        </Button>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={
            run.phase === 'reading'
              ? 'h-full w-1/3 animate-pulse bg-primary'
              : 'h-full bg-primary transition-all'
          }
          style={run.phase === 'reading' ? undefined : { width: `${percent}%` }}
        />
      </div>
      <progress
        className="sr-only"
        max={run.total || undefined}
        value={run.done}
      />
    </div>
  );
}

function RunReport({ run }: { run: WordPressProductRun }) {
  const { counts } = run;
  const parts: Array<[string, number | undefined]> = [
    ['created', counts.created],
    ['taken over or changed', counts.updated],
    ['restored from the trash', counts.restored],
    ['unchanged', counts.unchanged],
    ['failed', counts.failed],
  ];
  const said = parts
    .filter(([, n]) => n)
    .map(([label, n]) => `${formatCount(n ?? 0)} ${label}`);
  return (
    <div className="space-y-2 text-sm">
      <p>
        <span className="font-medium">
          Last send ({run.kind === 'full' ? 'all' : 'changes'}):{' '}
          {STATUS[run.status]}
        </span>
        <span className="text-muted-foreground">
          {' '}
          · {formatDateTime(run.finishedAt ?? run.startedAt)}
        </span>
      </p>
      {said.length > 0 && <p>{said.join(', ')}.</p>}
      {run.error && (
        <p role="alert" className="text-destructive">
          {run.error}
        </p>
      )}
      {run.problemCount > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            {formatCount(run.problemCount)}{' '}
            {run.problemCount === 1 ? 'problem' : 'problems'}
          </summary>
          <ul className="mt-2 space-y-1 pl-4">
            {run.problems.map((text, n) => (
              <li key={n}>{text}</li>
            ))}
            {run.problemCount > run.problems.length && (
              <li className="text-muted-foreground">
                The first {formatCount(run.problems.length)} are kept.
              </li>
            )}
          </ul>
        </details>
      )}
    </div>
  );
}
