import { LOW_STOCK, type ProductListItem } from '@ecomshop/shared';
import { PRICES_INCLUDE_VAT, SHOP_TYPES } from '@ecomshop/shared/constants';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2, Plus } from 'lucide-react';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { PageHeader } from '@/components/layout/page-header';
import {
  type Issue,
  type ListSearch,
  type Sort,
  type Status,
  listTitle,
  parseListSearch,
  rememberListSearch,
} from '@/components/products/product-list';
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
import {
  productListQuery,
  productStatsQuery,
  refetchFromStart,
} from '@/lib/catalog';
import { formatChf, formatCount, formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { cn } from '@/lib/utils';

/** A row's height before it is measured. */
const ROW_HEIGHT = 53;
/** Load the next page when this many loaded rows are left below the view. */
const LOAD_AHEAD = 20;

export const Route = createFileRoute('/_app/products/')({
  // Search, filters and sorting live in the URL (see product-list.ts).
  validateSearch: parseListSearch,
  // The first page, on arriving at the list. Later search changes load in
  // the page itself (typing is debounced), so they never hold navigation.
  shouldReload: false,
  loader: ({ location }) =>
    Promise.all([
      queryClient.ensureInfiniteQueryData(
        productListQuery(
          parseListSearch(location.search as Record<string, unknown>),
        ),
      ),
      queryClient.ensureQueryData(productStatsQuery()),
    ]),
  staticData: { crumb: 'Products' },
  component: ProductsPage,
});

const statusItems: { value: Status; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const issueItems: { value: Issue; label: string }[] = [
  { value: 'none', label: 'All products' },
  { value: 'no-price', label: 'Price not set' },
  { value: 'low-stock', label: 'Low stock' },
  { value: 'out-of-stock', label: 'Out of stock' },
];

function ProductsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  useEffect(() => rememberListSearch(search), [search]);

  // Search as typing pauses; filters and sorting at once.
  const typed = useDebouncedValue(search.q, 250);
  // A cleared search applies at once, with the other filters it's cleared
  // with (Clear filters), rather than one request later.
  const q = search.q === undefined ? undefined : typed;
  const list = useInfiniteQuery({
    ...productListQuery({ ...search, q }),
    // While a new search loads, keep showing the last results.
    placeholderData: keepPreviousData,
  });
  const { data: stats } = useQuery(productStatsQuery());
  const items = uniqueById(list.data?.pages.flatMap((page) => page.items));
  const total = list.data?.pages[0]?.total ?? 0;
  const filtered = Boolean(search.q?.trim() || search.status || search.issue);
  // The old search's rows and totals: while the typed text waits for the
  // pause, and while the new search loads.
  const stale =
    list.isPlaceholderData || (search.q ?? '').trim() !== (q ?? '').trim();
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
  const update = (change: Partial<ListSearch>) =>
    void navigate({
      search: (prev) =>
        parseListSearch({ ...prev, ...change } as Record<string, unknown>),
      replace: true,
    });

  const toggleSort = (sort: Sort) =>
    update({
      sort,
      dir:
        (search.sort ?? 'name') === sort && search.dir !== 'desc'
          ? 'desc'
          : undefined,
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description={
          stats &&
          `${formatQuantity(stats.total, 'product')}, ${formatCount(stats.active)} active` +
            (filtered && list.data && !stale
              ? ` · ${formatCount(total)} match`
              : '') +
            '.'
        }
        actions={
          <Link to="/products/new" className={buttonVariants()}>
            <Plus />
            New product
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          placeholder="Search by name or SKU"
          aria-label="Search products"
          value={search.q ?? ''}
          onChange={(event) => update({ q: event.target.value })}
          className="max-w-xs"
        />
        <Select
          items={statusItems}
          value={search.status ?? 'all'}
          onValueChange={(value) => update({ status: value as Status })}
        >
          <SelectTrigger aria-label="Status" className="w-36!">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statusItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={issueItems}
          value={search.issue ?? 'none'}
          onValueChange={(value) => update({ issue: value as Issue })}
        >
          <SelectTrigger aria-label="Show" className="w-40!">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {issueItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtered && (
          <Button
            variant="ghost"
            onClick={() =>
              update({ q: undefined, status: undefined, issue: undefined })
            }
          >
            Clear filters
          </Button>
        )}
      </div>

      {/* Scrolls sideways on narrow screens instead of pushing the page wider. */}
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableHead sort="name" search={search} onSort={toggleSort}>
                Product
              </SortableHead>
              {SHOP_TYPES.map((type) => (
                <SortableHead
                  key={type}
                  sort={type}
                  search={search}
                  onSort={toggleSort}
                  numeric
                >
                  <div>{SHOP_TYPE_LABELS[type]} price</div>
                  <div className="text-xs font-normal text-muted-foreground">
                    {PRICES_INCLUDE_VAT[type] ? 'incl. VAT' : 'excl. VAT'}
                  </div>
                </SortableHead>
              ))}
              <SortableHead
                sort="stock"
                search={search}
                onSort={toggleSort}
                numeric
              >
                Stock
              </SortableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <ProductRows
            items={items}
            // After a failed page, wait for Retry rather than asking again;
            // and never load more of the old search while the new one's
            // first page loads.
            hasMore={list.hasNextPage && !list.isFetchNextPageError && !stale}
            loadMore={() => {
              if (!list.isFetchingNextPage) void list.fetchNextPage();
            }}
            empty={
              list.isError ? (
                <span className="text-destructive">
                  Couldn’t load the products.{' '}
                  <RetryButton onClick={() => void list.refetch()} />
                </span>
              ) : list.isPending ? (
                'Loading…'
              ) : filtered ? (
                'No products match these filters.'
              ) : (
                'No products yet.'
              )
            }
          />
        </Table>
      </div>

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
                        productListQuery({ ...search, q }).queryKey,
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

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="link" size="sm" className="h-auto p-0" onClick={onClick}>
      Retry
    </Button>
  );
}

/**
 * Each product once. Offset pages can overlap when the list changes between
 * two loads (an edit moves a product past the page boundary).
 */
function uniqueById(items: ProductListItem[] = []): ProductListItem[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
}

/**
 * The table's rows, drawing only those near the screen (the page scrolls,
 * not the table), and asking for the next page before the end is reached.
 */
function ProductRows({
  items,
  hasMore,
  loadMore,
  empty,
}: {
  items: ProductListItem[];
  hasMore: boolean;
  loadMore: () => void;
  empty: ReactNode;
}) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  // Where the rows start on the page, for the window virtualizer; it moves
  // when anything above them changes size (the filters wrap, say).
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const body = bodyRef.current;
      if (body) {
        setScrollMargin(body.getBoundingClientRect().top + window.scrollY);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);
  // TanStack Virtual's functions can't be memoized by the React Compiler,
  // which the admin doesn't use.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
    scrollMargin,
    getItemKey: (index) => items[index].id,
  });
  const rows = virtualizer.getVirtualItems();
  const lastShown = rows.at(-1)?.index ?? -1;

  useEffect(() => {
    if (hasMore && lastShown >= items.length - LOAD_AHEAD) loadMore();
  }, [hasMore, lastShown, items.length, loadMore]);

  if (items.length === 0) {
    return (
      <TableBody ref={bodyRef}>
        <TableRow>
          <TableCell
            colSpan={6}
            className="h-24 text-center text-muted-foreground"
          >
            {empty}
          </TableCell>
        </TableRow>
      </TableBody>
    );
  }

  // Empty rows stand in for the ones not drawn, above and below.
  const before = rows.length > 0 ? rows[0].start - scrollMargin : 0;
  const after =
    rows.length > 0
      ? virtualizer.getTotalSize() - (rows[rows.length - 1].end - scrollMargin)
      : 0;
  return (
    <TableBody ref={bodyRef}>
      {before > 0 && <tr aria-hidden style={{ height: before }} />}
      {rows.map((row) => (
        <ProductRow
          key={row.key}
          product={items[row.index]}
          index={row.index}
          measure={virtualizer.measureElement}
        />
      ))}
      {after > 0 && <tr aria-hidden style={{ height: after }} />}
    </TableBody>
  );
}

function ProductRow({
  product,
  index,
  measure,
}: {
  product: ProductListItem;
  index: number;
  measure: (element: Element | null) => void;
}) {
  const title = listTitle(product);
  return (
    <TableRow data-index={index} ref={measure}>
      {/* Long titles are cut with "…" so the prices stay in view. */}
      <TableCell className="max-w-80 min-w-48">
        <div className="flex items-center gap-3">
          {/* The main image's thumbnail; a blank square without one. */}
          <div className="size-10 shrink-0 overflow-hidden rounded-md border bg-muted">
            {product.thumbnailUrl && (
              <img
                src={product.thumbnailUrl}
                alt=""
                loading="lazy"
                className="size-full object-contain"
              />
            )}
          </div>
          <div className="min-w-0">
            <Link
              to="/products/$productId"
              params={{ productId: product.id }}
              title={title}
              className="block truncate font-medium hover:underline"
            >
              {title}
            </Link>
            <div className="truncate font-mono text-xs text-muted-foreground">
              {product.sku}
            </div>
          </div>
        </div>
      </TableCell>
      {SHOP_TYPES.map((type) => (
        <TableCell
          key={type}
          className={cn(
            'text-right tabular-nums',
            product.prices[type] === null && 'text-muted-foreground',
          )}
        >
          {formatChf(product.prices[type])}
        </TableCell>
      ))}
      <TableCell className="text-right">
        <StockBadge stock={product.stock} />
      </TableCell>
      <TableCell>
        {product.active ? (
          <Badge variant="secondary">Active</Badge>
        ) : (
          <Badge variant="outline" className="text-muted-foreground">
            Inactive
          </Badge>
        )}
      </TableCell>
    </TableRow>
  );
}

/** A column header that sorts the list by it; a second click reverses. */
function SortableHead({
  sort,
  search,
  onSort,
  numeric,
  children,
}: {
  sort: Sort;
  search: ListSearch;
  onSort: (sort: Sort) => void;
  numeric?: boolean;
  children: ReactNode;
}) {
  const active = (search.sort ?? 'name') === sort;
  const desc = search.dir === 'desc';
  const Icon = !active ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
  return (
    <TableHead
      className={numeric ? 'text-right' : undefined}
      aria-sort={active ? (desc ? 'descending' : 'ascending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(sort)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
          numeric && 'flex-row-reverse text-right',
        )}
      >
        <span>{children}</span>
        <Icon
          aria-hidden
          className={cn('size-3.5 shrink-0', !active && 'opacity-40')}
        />
      </button>
    </TableHead>
  );
}

function StockBadge({ stock }: { stock: number }) {
  if (stock < 0)
    return (
      <Badge variant="destructive">Oversold by {formatCount(-stock)}</Badge>
    );
  if (stock === 0) return <Badge variant="destructive">Out of stock</Badge>;
  if (stock <= LOW_STOCK)
    return <Badge variant="secondary">{formatCount(stock)} left</Badge>;
  return <span className="tabular-nums">{formatCount(stock)}</span>;
}
