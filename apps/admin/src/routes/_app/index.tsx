import { isAdmin, useAdmin } from '@/lib/access';
import { LOW_STOCK, type ProductStats } from '@ecomshop/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import {
  ChevronRight,
  CircleDollarSign,
  EyeOff,
  PackageX,
  Plus,
  ShoppingCart,
  TriangleAlert,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { TINTED_PAGE } from '@/components/layout/tinted-page';
import type { ListSearch } from '@/components/products/product-list';
import { buttonVariants } from '@/components/ui/button';
import {
  DASHBOARD_SHOPS,
  dashboardShopsQuery,
  productStatsQuery,
} from '@/lib/catalog';
import { formatCount, formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/')({
  loader: () =>
    Promise.all([
      queryClient.ensureQueryData(dashboardShopsQuery()),
      queryClient.ensureQueryData(productStatsQuery()),
    ]),
  staticData: { crumb: 'Dashboard' },
  component: DashboardPage,
});

function DashboardPage() {
  const admin = isAdmin(useAdmin());
  const { data: stats } = useSuspenseQuery(productStatsQuery());

  return (
    <div className={TINTED_PAGE}>
      <div className="mx-auto max-w-6xl space-y-6 2xl:max-w-7xl">
        <PageHeader
          title="Dashboard"
          description="What your shops can sell today, and what needs a look."
          actions={
            admin && (
              <div className="flex gap-2">
                <Link
                  to="/shops/new"
                  className={buttonVariants({ variant: 'outline' })}
                >
                  New shop
                </Link>
                <Link to="/products/new" className={buttonVariants()}>
                  <Plus />
                  New product
                </Link>
              </div>
            )
          }
        />
        <ReadyToSell stats={stats} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <NeedsAttention stats={stats} />
          <div className="space-y-6">
            <Shops stats={stats} />
            <Orders />
          </div>
        </div>
      </div>
    </div>
  );
}

const CARD = 'rounded-xl border bg-card';
const ROW_LINK =
  'group flex items-center gap-3.5 border-t px-5 outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset';

function CardHeading({
  id,
  title,
  description,
  action,
}: {
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-5 pt-4 pb-3">
      <div>
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {description && (
          <p className="text-[13px] text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

/**
 * The number that matters: products every shop can sell. The bar splits
 * all products into ready, active but out of stock, active and in stock
 * but missing a price, and inactive.
 */
function ReadyToSell({ stats }: { stats: ProductStats }) {
  const missingPrice = Math.max(
    0,
    stats.active - stats.ready - stats.activeOutOfStock,
  );
  const inactive = stats.total - stats.active;
  const parts: {
    label: string;
    value: number;
    color: string;
    search?: ListSearch;
  }[] = [
    { label: 'Ready', value: stats.ready, color: 'bg-green-600' },
    {
      label: 'Out of stock',
      value: stats.activeOutOfStock,
      color: 'bg-red-300 dark:bg-red-900',
      search: { status: 'active', issue: 'out-of-stock' },
    },
    {
      // Not linked: the list's "Price not set" also holds products that
      // are out of stock or inactive.
      label: 'In stock, a price missing',
      value: missingPrice,
      color: 'bg-amber-300 dark:bg-amber-800',
    },
    {
      label: 'Inactive',
      value: inactive,
      color: 'bg-neutral-300 dark:bg-neutral-700',
      search: { status: 'inactive' },
    },
  ];
  const shown = parts.filter((part) => part.value > 0);
  return (
    <section
      aria-labelledby="ready-title"
      className={cn(CARD, 'flex flex-col gap-4 p-6')}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="ready-title" className="font-semibold">
            Ready to sell
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Active, in stock and priced for every shop type.
          </p>
        </div>
        <p className="flex items-baseline gap-2">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">
            {formatCount(stats.ready)}
          </span>
          <span className="text-muted-foreground">
            of {formatQuantity(stats.total, 'product')}
            {stats.total > 0 && ` · ${readyShare(stats.ready, stats.total)}`}
          </span>
        </p>
      </div>
      {stats.total > 0 && (
        <div
          // The legend below gives the same numbers in words.
          aria-hidden
          className="flex h-3 gap-0.5 overflow-hidden rounded-full"
        >
          {shown.map((part) => (
            <div
              key={part.label}
              className={part.color}
              style={{ flex: part.value }}
            />
          ))}
        </div>
      )}
      <ul className="flex flex-wrap gap-x-7 gap-y-2 text-[13px]">
        {shown.map((part) => {
          const content = (
            <>
              <span
                aria-hidden
                className={cn('size-2.5 rounded-[3px]', part.color)}
              />
              {part.label}
              <strong className="font-semibold tabular-nums">
                {formatCount(part.value)}
              </strong>
            </>
          );
          return (
            <li key={part.label}>
              {part.search ? (
                <Link
                  to="/products"
                  search={part.search}
                  className="inline-flex items-center gap-2 rounded-sm underline-offset-3 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {content}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-2">
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The ready share, rounded down so it says 100% only when every product
 * is ready, and "<1%" rather than 0% when some are.
 */
function readyShare(ready: number, total: number): string {
  const percent = Math.floor((ready / total) * 100);
  return percent === 0 && ready > 0 ? '<1%' : `${percent}%`;
}

/** One row per problem, each opening the matching products. */
function NeedsAttention({ stats }: { stats: ProductStats }) {
  const issues: {
    label: string;
    why: string;
    count: number;
    icon: ReactNode;
    tone: string;
    search: ListSearch;
  }[] = [
    {
      label: 'Out of stock',
      why: 'Can’t be bought in any shop',
      count: stats.outOfStock,
      icon: <PackageX />,
      tone: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
      search: { issue: 'out-of-stock' },
    },
    {
      label: 'Low stock',
      why: `1 to ${formatCount(LOW_STOCK)} left`,
      count: stats.lowStock,
      icon: <TriangleAlert />,
      tone: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-400',
      search: { issue: 'low-stock' },
    },
    {
      label: 'Price not set',
      why: 'Shops of that type can’t sell it',
      count: stats.noPrice,
      icon: <CircleDollarSign />,
      tone: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-400',
      search: { issue: 'no-price' },
    },
    {
      label: 'Inactive',
      why: 'Hidden in every shop',
      count: stats.total - stats.active,
      icon: <EyeOff />,
      tone: 'bg-muted text-muted-foreground',
      search: { status: 'inactive' },
    },
  ];
  return (
    <section
      aria-labelledby="attention-title"
      className={cn(CARD, 'overflow-hidden')}
    >
      <CardHeading
        id="attention-title"
        title="Needs attention"
        description="Each opens the matching products."
      />
      <ul>
        {issues.map((issue) => (
          <li key={issue.label}>
            <Link
              to="/products"
              search={issue.search}
              className={cn(ROW_LINK, 'py-3.5')}
            >
              <span
                aria-hidden
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4',
                  issue.count > 0
                    ? issue.tone
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {issue.icon}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{issue.label}</span>
                <span className="text-[13px] text-muted-foreground">
                  {issue.why}
                </span>
              </span>
              <span
                className={cn(
                  'text-lg font-semibold tabular-nums',
                  issue.count === 0 && 'text-muted-foreground',
                )}
              >
                {formatCount(issue.count)}
              </span>
              <ChevronRight
                aria-hidden
                className="size-4 text-muted-foreground/60 group-hover:text-foreground"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The first shops by name, each with how many products it can sell. */
function Shops({ stats }: { stats: ProductStats }) {
  const { data } = useSuspenseQuery(dashboardShopsQuery());
  const more = data.total - data.items.length;
  return (
    <section
      aria-labelledby="shops-title"
      className={cn(CARD, 'overflow-hidden')}
    >
      <CardHeading
        id="shops-title"
        title="Shops"
        action={
          data.total > 0 && (
            <Link
              to="/shops"
              className="rounded-sm text-[13px] text-muted-foreground underline-offset-3 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              All {formatCount(data.total)}
            </Link>
          )
        }
      />
      {data.items.length === 0 ? (
        <p className="border-t px-5 py-4 text-[13px] text-muted-foreground">
          No shops yet.{' '}
          <Link to="/shops/new" className="text-foreground underline">
            Add one
          </Link>
          .
        </p>
      ) : (
        <ul>
          {data.items.map((shop) => (
            <li key={shop.id}>
              <Link
                to="/shops/$shopId"
                params={{ shopId: shop.id }}
                className={cn(ROW_LINK, 'justify-between py-3')}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">
                    {shop.name}{' '}
                    <span className="font-normal text-muted-foreground">
                      {SHOP_TYPE_LABELS[shop.type]}
                    </span>
                  </span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {shop.domain ?? 'No domain'}
                  </span>
                </span>
                {/* Missing from an API older than this page, for a moment
                    during a deploy. */}
                {stats.forSale && (
                  <span className="text-[13px] whitespace-nowrap text-muted-foreground">
                    <strong className="font-semibold text-foreground tabular-nums">
                      {formatCount(stats.forSale[shop.type])}
                    </strong>{' '}
                    for sale
                  </span>
                )}
              </Link>
            </li>
          ))}
          {more > 0 && (
            <li className="border-t px-5 py-2.5 text-[13px] text-muted-foreground">
              The first {DASHBOARD_SHOPS} by name;{' '}
              <Link to="/shops" className="text-foreground underline">
                {formatQuantity(more, 'more shop')}
              </Link>
              .
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** The way to the orders (no counts here yet). */
function Orders() {
  return (
    <section
      aria-labelledby="orders-title"
      className="flex items-start gap-3.5 rounded-xl border border-dashed bg-card px-5 py-4"
    >
      <ShoppingCart
        aria-hidden
        className="mt-0.5 size-5 shrink-0 text-muted-foreground"
      />
      <div>
        <h2 id="orders-title" className="font-semibold">
          Orders
        </h2>
        <p className="text-[13px] text-muted-foreground">
          What customers ordered and paid, to send.{' '}
          <Link to="/orders" className="underline underline-offset-3">
            See the orders
          </Link>
        </p>
      </div>
    </section>
  );
}
