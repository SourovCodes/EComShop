import { LOW_STOCK } from '@ecomshop/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { productStatsQuery, shopCountQuery } from '@/lib/catalog';
import { formatCount } from '@/lib/format';
import { queryClient } from '@/lib/query-client';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/')({
  loader: () =>
    Promise.all([
      queryClient.ensureQueryData(shopCountQuery()),
      queryClient.ensureQueryData(productStatsQuery()),
    ]),
  staticData: { crumb: 'Dashboard' },
  component: DashboardPage,
});

function DashboardPage() {
  const { data: shopCount } = useSuspenseQuery(shopCountQuery());
  const { data: stats } = useSuspenseQuery(productStatsQuery());
  const { noPrice, lowStock: low, outOfStock: out } = stats;

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Your shops at a glance." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link to="/shops" className={STAT_LINK}>
          <Stat label="Shops" value={shopCount} />
        </Link>
        <Link to="/products" className={STAT_LINK}>
          <Stat label="Products" value={stats.total} />
        </Link>
        <Link
          to="/products"
          search={{ status: 'active' }}
          className={STAT_LINK}
        >
          <Stat
            label="Active"
            value={stats.active}
            hint="Sold in every shop."
          />
        </Link>
        <Link
          to="/products"
          search={{ issue: 'no-price' }}
          className={STAT_LINK}
        >
          <Stat
            label="Price not set"
            value={noPrice}
            hint="Missing for at least one shop type."
            warn={noPrice > 0}
          />
        </Link>
        <Link
          to="/products"
          search={{ issue: 'low-stock' }}
          className={STAT_LINK}
        >
          <Stat
            label="Low stock"
            value={low}
            hint={`${formatCount(LOW_STOCK)} or fewer left.`}
            warn={low > 0}
          />
        </Link>
        <Link
          to="/products"
          search={{ issue: 'out-of-stock' }}
          className={STAT_LINK}
        >
          <Stat
            label="Out of stock"
            value={out}
            hint="None left, or oversold."
            warn={out > 0}
          />
        </Link>
      </div>
    </div>
  );
}

const STAT_LINK =
  'rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

/** A number on the dashboard; each sits in a link to the matching list. */
function Stat({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: number;
  hint?: string;
  warn?: boolean;
}) {
  return (
    <Card className="h-full transition-colors hover:bg-muted/50">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle
          className={cn(
            'text-3xl tabular-nums',
            warn && 'text-amber-600 dark:text-amber-500',
          )}
        >
          {formatCount(value)}
        </CardTitle>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardHeader>
    </Card>
  );
}
