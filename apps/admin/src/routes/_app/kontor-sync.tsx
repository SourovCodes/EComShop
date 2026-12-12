import { adminsOnly } from '@/lib/access';
import {
  KONTOR_AUTO_SYNC_HOURS,
  KONTOR_SYNC_PROBLEMS_MAX,
  type KontorSyncCounts,
  type KontorSyncKind,
  type KontorSyncRun,
} from '@ecomshop/shared';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  CheckIcon,
  CloudDownloadIcon,
  RefreshCwIcon,
  SquareIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCount, formatDateTime } from '@/lib/format';
import {
  kontorImagesLeftOutQuery,
  kontorSettingsQuery,
  kontorSyncCurrentQuery,
  kontorSyncEnded,
  kontorSyncRunsQuery,
  saveKontorSettings,
  serverNow,
  startKontorSync,
  stopKontorSync,
} from '@/lib/kontor-sync';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/kontor-sync')({
  beforeLoad: adminsOnly,
  loader: () =>
    Promise.all([
      queryClient.ensureQueryData(kontorSyncRunsQuery()),
      queryClient.ensureQueryData(kontorSyncCurrentQuery()),
      queryClient.ensureQueryData(kontorSettingsQuery()),
    ]),
  staticData: { crumb: 'Kontor sync' },
  component: KontorSyncPage,
});

/**
 * Products from Kontor (the CRM): start a sync (it runs in the background,
 * with its progress here), see what the last ones did, and set automatic
 * syncs.
 */
function KontorSyncPage() {
  const { data: runs } = useSuspenseQuery(kontorSyncRunsQuery());
  const current = useQuery(kontorSyncCurrentQuery()).data ?? null;
  useRunEnded(current);
  const last = runs.find((run) => run.status !== 'running');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Kontor sync"
        description="Products come from Kontor with their manufacturers, categories and images, and are read-only here."
      />
      <SyncCard current={current} />
      {last && <Report run={last} />}
      <ImagesLeftOut />
      <Settings />
      {/* The running one with its live numbers. */}
      <Runs
        runs={runs.map((run) => (run.id === current?.id ? current : run))}
      />
    </div>
  );
}

/** Refetches everything a run changed once it ends, and says how it went. */
function useRunEnded(current: KontorSyncRun | null) {
  const running = useRef<string | null>(null);
  useEffect(() => {
    if (current) {
      running.current = current.id;
      return;
    }
    const ended = running.current;
    if (!ended) return;
    running.current = null;
    void kontorSyncEnded().then(() => {
      const run = queryClient
        .getQueryData(kontorSyncRunsQuery().queryKey)
        ?.find((each) => each.id === ended);
      if (run?.status === 'done') toast.success('Kontor sync done');
      else if (run?.status === 'stopped') toast('Kontor sync stopped');
      else if (run) toast.error('Kontor sync failed');
    });
  }, [current]);
}

const PHASES: Record<KontorSyncRun['phase'], string> = {
  manufacturers: 'Manufacturers',
  reading: 'Read Kontor',
  products: 'Save products',
  images: 'Images',
};
const PHASE_ORDER: KontorSyncRun['phase'][] = [
  'manufacturers',
  'reading',
  'products',
  'images',
];

function SyncCard({ current }: { current: KontorSyncRun | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    action()
      .catch((failure: unknown) => {
        setError(errorMessage(failure));
        // E.g. one started meanwhile (409): show it.
        void queryClient.invalidateQueries({
          queryKey: kontorSyncCurrentQuery().queryKey,
        });
      })
      .finally(() => setBusy(false));
  };
  const start = (kind: KontorSyncKind) => act(() => startKontorSync(kind));
  const stop = () => act(stopKontorSync);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Product sync</CardTitle>
        <CardDescription>
          Sync changes reads only the articles Kontor changed since the last
          sync. A full sync reads every article, and also makes the products
          Kontor no longer has inactive. Either can take a while; it goes on
          when you leave this page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {current ? (
          <Progress run={current} onStop={stop} stopping={busy} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => start('changes')}>
              <RefreshCwIcon />
              Sync changes
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => start('full')}
            >
              <CloudDownloadIcon />
              Full sync
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Progress({
  run,
  onStop,
  stopping,
}: {
  run: KontorSyncRun;
  onStop: () => void;
  stopping: boolean;
}) {
  const now = useServerNow();
  const share = run.total > 0 ? Math.min(1, run.done / run.total) : null;
  const waiting = run.stepStartedAt
    ? `waiting for Kontor, ${duration(run.stepStartedAt, now)}`
    : null;
  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          {run.kind === 'full' ? 'Full sync' : 'Syncing changes'}, running{' '}
          {duration(run.startedAt, now)}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={stopping}
          onClick={onStop}
        >
          <SquareIcon />
          Stop
        </Button>
      </div>
      <Steps phase={run.phase} />
      <p className="text-sm">
        {PHASES[run.phase]}
        {run.detail && `: ${run.detail}`}
        {run.total > 0 &&
          ` · ${formatCount(run.done)} of ${formatCount(run.total)}`}
        {run.phase === 'images' && run.total > 0 && ' products'}
        {waiting && ` · ${waiting}`}
        {run.phase === 'manufacturers' && ' · reading Kontor'}
      </p>
      <Bar share={share} />
      {run.phase === 'images' && <ImageRate run={run} now={now} />}
      <CountList counts={run.counts} />
    </div>
  );
}

/** The run's steps, the current one marked. */
function Steps({ phase }: { phase: KontorSyncRun['phase'] }) {
  const at = PHASE_ORDER.indexOf(phase);
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-xs">
      {PHASE_ORDER.map((step, index) => (
        <li key={step} className="flex items-center gap-1">
          {index > 0 && <span className="text-muted-foreground">→</span>}
          <span
            aria-current={index === at ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1 rounded-full border px-2 py-0.5',
              index < at && 'text-muted-foreground',
              index === at &&
                'border-primary bg-primary text-primary-foreground',
              index > at && 'border-dashed text-muted-foreground',
            )}
          >
            {index < at && <CheckIcon className="size-3" />}
            {PHASES[step]}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** How far the phase is; without a total, a moving bar shows it's working. */
function Bar({ share }: { share: number | null }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <progress
        className="sr-only"
        aria-label="Progress"
        max={1}
        value={share ?? undefined}
      />
      <div
        aria-hidden
        className={cn(
          'h-full rounded-full bg-primary transition-[width] duration-700',
          share === null && 'w-full animate-pulse opacity-40',
        )}
        style={share === null ? undefined : { width: `${share * 100}%` }}
      />
    </div>
  );
}

/** Products a second and the time left, once there is enough to tell. */
function ImageRate({ run, now }: { run: KontorSyncRun; now: string }) {
  if (!run.phaseStartedAt || run.done < 5) return null;
  const seconds =
    (new Date(now).getTime() - new Date(run.phaseStartedAt).getTime()) / 1000;
  if (seconds < 10) return null;
  const rate = run.done / seconds;
  const images = (run.counts.imagesAdded ?? 0) / seconds;
  const left = new Date(
    new Date(now).getTime() + ((run.total - run.done) / rate) * 1000,
  ).toISOString();
  return (
    <p className="text-sm text-muted-foreground">
      {rate.toFixed(1)} products ({images.toFixed(1)} images) a second · about{' '}
      {duration(now, left)} left
    </p>
  );
}

/** The API's time now, as text, renewed every second. */
function useServerNow(): string {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const COUNT_LABELS: [keyof KontorSyncCounts, string][] = [
  ['added', 'added'],
  ['updated', 'updated'],
  ['unchanged', 'unchanged'],
  ['back', 'back in Kontor'],
  ['madeInactive', 'made inactive'],
  ['manufacturers', 'manufacturers changed'],
  ['imagesAdded', 'images added'],
  ['imagesRemoved', 'images removed'],
  ['imageProblems', 'image problems'],
];

function CountList({ counts }: { counts: KontorSyncCounts }) {
  const shown = COUNT_LABELS.filter(([key]) => (counts[key] ?? 0) > 0);
  if (shown.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {shown
        .map(([key, label]) => `${formatCount(counts[key] ?? 0)} ${label}`)
        .join(' · ')}
    </p>
  );
}

const STATUS: Record<
  KontorSyncRun['status'],
  {
    label: string;
    variant: 'default' | 'secondary' | 'destructive' | 'outline';
  }
> = {
  running: { label: 'Running', variant: 'secondary' },
  done: { label: 'Done', variant: 'default' },
  failed: { label: 'Failed', variant: 'destructive' },
  stopped: { label: 'Stopped', variant: 'outline' },
  interrupted: { label: 'Interrupted', variant: 'outline' },
};

/** What the last finished run did, and its problems. */
function Report({ run }: { run: KontorSyncRun }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Last sync <StatusBadge run={run} />
        </CardTitle>
        <CardDescription>
          <RunSummary run={run} />
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <RunDetails run={run} />
      </CardContent>
    </Card>
  );
}

function StatusBadge({ run }: { run: KontorSyncRun }) {
  return (
    <Badge variant={STATUS[run.status].variant}>
      {STATUS[run.status].label}
    </Badge>
  );
}

/** "Full sync, started here, 12.12.2026 10:00 (3 min 20 s)." */
function RunSummary({ run }: { run: KontorSyncRun }) {
  return (
    <>
      {run.kind === 'full' ? 'Full sync' : 'Changes'},{' '}
      {run.trigger === 'auto' ? 'automatic' : 'started here'},{' '}
      {formatDateTime(run.startedAt)}
      {run.finishedAt && ` (${duration(run.startedAt, run.finishedAt)})`}.
      {run.status === 'interrupted' &&
        ' The API stopped while it ran; sync again to finish.'}
    </>
  );
}

/** A run's error, counts and problems (open from the start in a panel). */
function RunDetails({
  run,
  open = false,
}: {
  run: KontorSyncRun;
  open?: boolean;
}) {
  return (
    <>
      {run.error && (
        <p role="alert" className="text-sm text-destructive">
          {run.error}
        </p>
      )}
      <CountList counts={run.counts} />
      {run.problems.length > 0 && (
        <details
          open={open}
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
        >
          <summary className="flex cursor-pointer items-center gap-2 font-medium">
            <TriangleAlertIcon className="size-4 shrink-0" />
            {formatCount(run.problems.length)}{' '}
            {run.problems.length === 1 ? 'problem' : 'problems'}
            {run.problems.length >= KONTOR_SYNC_PROBLEMS_MAX &&
              ` (only the first ${formatCount(KONTOR_SYNC_PROBLEMS_MAX)} are kept)`}
          </summary>
          <ul
            className={cn(
              'mt-2 list-disc space-y-1 pl-5',
              !open && 'max-h-80 overflow-y-auto',
            )}
          >
            {run.problems.map((problem, index) => (
              <li key={index}>{problem}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/**
 * Kontor images no sync can take as they are, each with why: they stay
 * listed (and aren't downloaded again) until Kontor's list for that
 * product changes. Loaded on its own, so the page works without it: it
 * shows once read, and stays hidden if it can't be.
 */
function ImagesLeftOut() {
  const { data: images } = useQuery(kontorImagesLeftOutQuery());
  if (!images || images.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TriangleAlertIcon className="size-4 shrink-0 text-amber-600" />
          Images left out
          <Badge variant="secondary">{formatCount(images.length)}</Badge>
        </CardTitle>
        <CardDescription>
          Kontor has these files, but they can't be used as they are. Fix them
          in Kontor (or take them out there): the next sync tries them again
          once that product's images change in Kontor.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>File</TableHead>
              <TableHead>Why</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {images.map((image) => (
              <TableRow key={`${image.productId}/${image.file}`}>
                <TableCell className="max-w-64">
                  <Link
                    to="/products/$productId"
                    params={{ productId: image.productId }}
                    title={image.name}
                    className="block truncate font-medium underline-offset-3 hover:underline"
                  >
                    {image.name}
                  </Link>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {image.sku}
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs break-all">
                  {image.file}
                </TableCell>
                <TableCell className="text-sm">{image.reason}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

const AUTO_ITEMS = [
  { value: 'off', label: 'Off' },
  ...KONTOR_AUTO_SYNC_HOURS.map((hours) => ({
    value: String(hours),
    label: hours === 1 ? 'Every hour' : `Every ${hours} hours`,
  })),
];

function Settings() {
  const { data: settings } = useSuspenseQuery(kontorSettingsQuery());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Automatic sync</CardTitle>
        <CardDescription>
          Syncs changes on its own (a full sync is only ever started here).
          {settings.nextAutoSync &&
            ` Next: ${formatDateTime(settings.nextAutoSync)}.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Select
          items={AUTO_ITEMS}
          value={
            settings.autoSyncHours ? String(settings.autoSyncHours) : 'off'
          }
          disabled={saving}
          onValueChange={(value) => {
            setSaving(true);
            setError(null);
            saveKontorSettings({
              autoSyncHours: value === 'off' ? null : Number(value),
            })
              .then(() => toast.success('Automatic sync saved'))
              .catch((failure: unknown) => setError(errorMessage(failure)))
              .finally(() => setSaving(false));
          }}
        >
          <SelectTrigger aria-label="Automatic sync" className="w-44!">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AUTO_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The last 20 runs; a finished one's row opens its report in a side panel
 * (the running one is shown above, with its progress).
 */
function Runs({ runs }: { runs: KontorSyncRun[] }) {
  // The run shown stays set while the panel slides shut, so it doesn't
  // empty; read again from the list while listed (refetches), and kept as
  // it was once past the last 20.
  const [opened, setOpened] = useState<KontorSyncRun>();
  const [panelOpen, setPanelOpen] = useState(false);
  const shown = opened && (runs.find((run) => run.id === opened.id) ?? opened);
  const openRun = (run: KontorSyncRun) => {
    setOpened(run);
    setPanelOpen(true);
  };
  if (runs.length === 0) return null;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Recent syncs</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Started</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Took</TableHead>
                <TableHead className="text-right">Added</TableHead>
                <TableHead className="text-right">Updated</TableHead>
                <TableHead className="text-right">Problems</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((run) => {
                const finished = run.status !== 'running';
                return (
                  <TableRow
                    key={run.id}
                    className={cn(finished && 'cursor-pointer')}
                    onClick={
                      finished
                        ? () => {
                            // Not when text is being selected.
                            if (!window.getSelection()?.isCollapsed) return;
                            openRun(run);
                          }
                        : undefined
                    }
                  >
                    <TableCell className="whitespace-nowrap">
                      {finished ? (
                        <button
                          type="button"
                          className="text-left underline-offset-3 hover:underline"
                          onClick={(event) => {
                            event.stopPropagation();
                            openRun(run);
                          }}
                        >
                          {formatDateTime(run.startedAt)}
                        </button>
                      ) : (
                        formatDateTime(run.startedAt)
                      )}
                    </TableCell>
                    <TableCell>
                      {run.kind === 'full' ? 'Full' : 'Changes'}
                      {run.trigger === 'auto' && (
                        <span className="text-muted-foreground"> · auto</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge run={run} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {run.finishedAt
                        ? duration(run.startedAt, run.finishedAt)
                        : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCount(run.counts.added ?? 0)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCount(
                        (run.counts.updated ?? 0) + (run.counts.back ?? 0),
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCount(run.problems.length)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Sheet
        open={panelOpen && shown !== undefined}
        onOpenChange={setPanelOpen}
      >
        <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-lg">
          {shown && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  Sync report <StatusBadge run={shown} />
                </SheetTitle>
                <SheetDescription>
                  <RunSummary run={shown} />
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-3 px-4 pb-4">
                {/* Keyed, so each run's problems start open. */}
                <RunDetails key={shown.id} run={shown} open />
                {shown.problems.length === 0 && !shown.error && (
                  <p className="text-sm text-muted-foreground">No problems.</p>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** "45 s", "3 min 20 s", "1 h 05 min". */
function duration(from: string, to: string): string {
  const seconds = Math.max(
    0,
    Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000),
  );
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}
