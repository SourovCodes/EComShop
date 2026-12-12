import { isAdmin, useAdmin } from '@/lib/access';
import { displayDomain, type Shop } from '@ecomshop/shared';
import { PRICES_INCLUDE_VAT, SHOP_TYPES } from '@ecomshop/shared/constants';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { Loader2, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import {
  type ShopListSearch,
  parseShopListSearch,
  rememberShopListSearch,
} from '@/components/shops/shop-list';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { refetchFromStart, shopListQuery } from '@/lib/catalog';
import { formatCount, formatQuantity } from '@/lib/format';
import { PAYMENT_METHOD_LABELS, SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { KontorShopName } from '@/components/shops/kontor-shop-name';

export const Route = createFileRoute('/_app/shops/')({
  // Search and type filter live in the URL (see shop-list.ts).
  validateSearch: parseShopListSearch,
  // The first page, on arriving at the list. Later search changes load in
  // the page itself (typing is debounced), so they never hold navigation.
  shouldReload: false,
  loader: ({ location }) =>
    queryClient.ensureInfiniteQueryData(
      shopListQuery(
        parseShopListSearch(location.search as Record<string, unknown>),
      ),
    ),
  staticData: { crumb: 'Shops' },
  component: ShopsPage,
});

const typeItems = [
  { value: 'all', label: 'All types' },
  ...SHOP_TYPES.map((type) => ({ value: type, label: SHOP_TYPE_LABELS[type] })),
];

function ShopsPage() {
  const admin = isAdmin(useAdmin());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  useEffect(() => rememberShopListSearch(search), [search]);

  // Search as typing pauses; the type filter at once. A cleared search
  // applies at once too (Clear filters).
  const typed = useDebouncedValue(search.q, 250);
  const q = search.q === undefined ? undefined : typed;
  const list = useInfiniteQuery({
    ...shopListQuery({ ...search, q }),
    // While a new search loads, keep showing the last results.
    placeholderData: keepPreviousData,
  });
  const items = uniqueById(list.data?.pages.flatMap((page) => page.items));
  const total = list.data?.pages[0]?.total ?? 0;
  const filtered = Boolean(search.q?.trim() || search.type);
  // The old search's rows and totals: while the typed text waits for the
  // pause, and while the new search loads.
  const stale =
    list.isPlaceholderData || (search.q ?? '').trim() !== (q ?? '').trim();
  // After a failed page, wait for Retry rather than asking again; and
  // never load more of the old search while the new one's first page loads.
  const hasMore = list.hasNextPage && !list.isFetchNextPageError && !stale;
  // The loaded pages refetching (after a save, or Retry), not a new page.
  const refreshing = list.isRefetching && !list.isFetchingNextPage;
  // A refetch failed (after a save, say) while older rows are on screen;
  // hidden while it is tried again.
  const refreshFailed =
    list.isError &&
    items.length > 0 &&
    !list.isFetchNextPageError &&
    !list.isFetching;

  /** Changes the list's search params. */
  const update = (change: Partial<ShopListSearch>) =>
    void navigate({
      search: (prev) =>
        parseShopListSearch({ ...prev, ...change } as Record<string, unknown>),
      replace: true,
    });

  // Loads the next page when the end of the list comes near the screen.
  const endRef = useRef<HTMLDivElement>(null);
  const { isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    const end = endRef.current;
    if (!end || !hasMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, isFetchingNextPage, fetchNextPage, items.length]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shops"
        description={
          list.data &&
          // Keeps the line (and the page below it) in place.
          (stale
            ? 'Searching…'
            : filtered
              ? `${formatQuantity(total, 'shop')} match.`
              : `${formatQuantity(total, 'shop')}.`)
        }
        actions={
          admin && (
            <Link to="/shops/new" className={buttonVariants()}>
              <Plus />
              New shop
            </Link>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          placeholder="Search by name or domain"
          aria-label="Search shops"
          value={search.q ?? ''}
          onChange={(event) => update({ q: event.target.value })}
          className="max-w-xs"
        />
        <Select
          items={typeItems}
          value={search.type ?? 'all'}
          onValueChange={(value) =>
            update({ type: value as ShopListSearch['type'] })
          }
        >
          <SelectTrigger aria-label="Type" className="w-36!">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {typeItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => update({ q: undefined, type: undefined })}
          >
            Clear filters
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Shop</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Payment methods</TableHead>
              <TableHead>Kontor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((shop) => (
              <ShopRow key={shop.id} shop={shop} />
            ))}
            {items.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="h-24 text-center text-muted-foreground"
                >
                  {list.isError ? (
                    <span className="text-destructive">
                      Couldn’t load the shops.{' '}
                      <RetryButton onClick={() => void list.refetch()} />
                    </span>
                  ) : list.isPending ? (
                    'Loading…'
                  ) : filtered ? (
                    'No shops match these filters.'
                  ) : (
                    'No shops yet.'
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div ref={endRef} />

      {items.length > 0 && (
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          aria-live="polite"
        >
          {(list.isFetchingNextPage || stale || refreshing) && (
            <Loader2 aria-hidden className="size-4 animate-spin" />
          )}
          {stale ? (
            <span>Searching…</span>
          ) : (
            <span>
              {formatCount(items.length)} of {formatCount(total)} loaded
              {refreshFailed ? (
                <span className="text-destructive">
                  ; couldn’t refresh the list.{' '}
                  <RetryButton
                    onClick={() =>
                      void refetchFromStart(
                        shopListQuery({ ...search, q }).queryKey,
                      )
                    }
                  />
                </span>
              ) : list.isFetchNextPageError ? (
                <span className="text-destructive">
                  ; couldn’t load more.{' '}
                  <RetryButton onClick={() => void list.fetchNextPage()} />
                </span>
              ) : list.hasNextPage ? (
                '; more load as you scroll.'
              ) : (
                '.'
              )}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

function ShopRow({ shop }: { shop: Shop }) {
  return (
    <TableRow>
      <TableCell>
        <Link
          to="/shops/$shopId"
          params={{ shopId: shop.id }}
          className="font-medium hover:underline"
        >
          {shop.name}
        </Link>
        <div className="font-mono text-xs text-muted-foreground">
          {displayDomain(shop.domain) ?? (
            <span className="font-sans italic">No domain</span>
          )}
        </div>
      </TableCell>
      <TableCell>
        <div>{SHOP_TYPE_LABELS[shop.type]}</div>
        <div className="text-xs text-muted-foreground">
          Prices {PRICES_INCLUDE_VAT[shop.type] ? 'incl.' : 'excl.'} VAT
        </div>
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          {shop.paymentMethods.map((method) => (
            <Badge key={method} variant="outline">
              {PAYMENT_METHOD_LABELS[method]}
            </Badge>
          ))}
        </div>
      </TableCell>
      <TableCell>
        {shop.kontorShopId ? (
          <KontorShopName id={shop.kontorShopId} />
        ) : (
          <span className="text-muted-foreground italic">Not linked</span>
        )}
      </TableCell>
    </TableRow>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="link" size="sm" className="h-auto p-0" onClick={onClick}>
      Retry
    </Button>
  );
}

/**
 * Each shop once. Offset pages can overlap when the list changes between
 * two loads (a renamed shop moves past the page boundary).
 */
function uniqueById(items: Shop[] = []): Shop[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
}
