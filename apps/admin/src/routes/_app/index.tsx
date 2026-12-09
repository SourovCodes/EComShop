import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import type { Product } from '@ecomshop/shared';
import { Link, createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import {
  hasMissingPrice,
  isLowStock,
  isOutOfStock,
  LOW_STOCK,
} from '@/components/products/product-list';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { productsQuery, shopsQuery } from '@/lib/catalog';
import { formatCount } from '@/lib/format';
import { queryClient } from '@/lib/query-client';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/')({
  // The page shows as soon as the shops are in; the product counts fill in
  // when the (large) product list arrives, rather than holding the page.
  loader: () => {
    void queryClient.prefetchQuery(productsQuery());
    return queryClient.ensureQueryData(shopsQuery());
  },
  staticData: { crumb: 'Dashboard' },
  component: DashboardPage,
});

function DashboardPage() {
  const { data: shops } = useSuspenseQuery(shopsQuery());
  const { data: products } = useQuery(productsQuery());
  /** How many products pass `test`; undefined while they're loading. */
  const count = (test: (p: Product) => boolean) =>
    products?.filter(test).length;
  const noPrice = count(hasMissingPrice);
  const low = count(isLowStock);
  const out = count(isOutOfStock);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Your shops at a glance." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link to="/shops" className={STAT_LINK}>
          <Stat label="Shops" value={shops.length} />
        </Link>
        <Link to="/products" className={STAT_LINK}>
          <Stat label="Products" value={products?.length} />
        </Link>
        <Link
          to="/products"
          search={{ status: 'active' }}
          className={STAT_LINK}
        >
          <Stat
            label="Active"
            value={count((p) => p.active)}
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
            warn={Boolean(noPrice)}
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
            warn={Boolean(low)}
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
            warn={Boolean(out)}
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
  /** undefined while loading. */
  value: number | undefined;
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
          {value === undefined ? (
            <Skeleton className="h-9 w-20" aria-label="Loading" />
          ) : (
            formatCount(value)
          )}
        </CardTitle>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardHeader>
    </Card>
  );
}
