import { isAdmin, useAdmin } from '@/lib/access';
import {
  LOW_STOCK,
  type ProductListItem,
  type ProductStats,
} from '@ecomshop/shared';
import {
  PRICES_INCLUDE_VAT,
  SHOP_TYPES,
  type ShopType,
} from '@ecomshop/shared/constants';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Loader2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { ManufacturerPicker } from '@/components/manufacturers/manufacturer-picker';
import { TINTED_PAGE } from '@/components/layout/tinted-page';
import {
  type ListSearch,
  type Sort,
  listTitle,
  parseListSearch,
  rememberListSearch,
} from '@/components/products/product-list';
import {
  SELL_STATE_LABELS,
  buyableShops,
  sellStates,
} from '@/components/products/sell-state';
import { Button, buttonVariants } from '@/components/ui/button';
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
  shopTypeCountsQuery,
} from '@/lib/catalog';
import { formatAmount, formatCount, formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { cn } from '@/lib/utils';

/** A row's height before it is measured. */
const ROW_HEIGHT = 57;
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
      queryClient.ensureQueryData(shopTypeCountsQuery()),
    ]),
  staticData: { crumb: 'Products' },
  component: ProductsPage,
});

/** The list's views, one per question, each a filter of the URL's. */
const views: {
  id: string;
  label: string;
  search: Pick<ListSearch, 'status' | 'issue'>;
}[] = [
  { id: 'all', label: 'All', search: {} },
  { id: 'out', label: 'Out of stock', search: { issue: 'out-of-stock' } },
  { id: 'low', label: 'Low stock', search: { issue: 'low-stock' } },
  { id: 'price', label: 'Price not set', search: { issue: 'no-price' } },
  { id: 'inactive', label: 'Inactive', search: { status: 'inactive' } },
];

/** Each view's count, from the products' stats. */
function viewCount(id: string, stats: ProductStats): number {
  switch (id) {
    case 'out':
      return stats.outOfStock;
    case 'low':
      return stats.lowStock;
    case 'price':
      return stats.noPrice;
    case 'inactive':
      return stats.total - stats.active;
    default:
      return stats.total;
  }
}

function ProductsPage() {
  const admin = isAdmin(useAdmin());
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
  const { data: shopCounts } = useQuery(shopTypeCountsQuery());
  // The view whose filters the URL holds; none for others (the dashboard's
  // Active link, say), which Clear filters resets.
  const view = views.find(
    (item) =>
      item.search.status === search.status &&
      item.search.issue === search.issue,
  );
  const searchRef = useRef<HTMLInputElement>(null);
  // "/" jumps to the search, unless typing somewhere already.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey) return;
      const target = event.target as HTMLElement;
      if (target.isContentEditable || target.closest('input, textarea, select'))
        return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const items = uniqueById(list.data?.pages.flatMap((page) => page.items));
  const total = list.data?.pages[0]?.total ?? 0;
  const filtered = Boolean(
    search.q?.trim() || search.status || search.issue || search.manufacturer,
  );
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
    <div className={TINTED_PAGE}>
      <div className="mx-auto max-w-6xl space-y-5 2xl:max-w-7xl">
        <PageHeader
          title="Products"
          description={
            stats &&
            `${formatQuantity(stats.total, 'product')}, ${formatCount(stats.active)} active. Prices in CHF.`
          }
          actions={
            admin && (
              <Link to="/products/new" className={buttonVariants()}>
                <Plus />
                New product
              </Link>
            )
          }
        />

        <nav aria-label="Views" className="flex flex-wrap gap-1 border-b">
          {views.map((item) => {
            const selected = item === view;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  update({
                    status: undefined,
                    issue: undefined,
                    ...item.search,
                  })
                }
                className={cn(
                  '-mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  selected
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
                {/* All products' counts: left out while a manufacturer
                    filter narrows the list, where they'd mislead. */}
                {stats && !search.manufacturer && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-xs tabular-nums',
                      selected
                        ? 'bg-foreground text-background'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {formatCount(viewCount(item.id, stats))}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <section
          aria-label="Product list"
          className="overflow-hidden rounded-xl border bg-card"
        >
          <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
            <label className="flex h-9 max-w-md flex-[1_1_18rem] items-center gap-2 rounded-lg border bg-background px-2.5 focus-within:ring-3 focus-within:ring-ring/50">
              <Search
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
              <input
                ref={searchRef}
                type="search"
                placeholder="Search by title or SKU"
                aria-label="Search products"
                aria-keyshortcuts="/"
                value={search.q ?? ''}
                onChange={(event) => update({ q: event.target.value })}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              {search.q ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    update({ q: undefined });
                    searchRef.current?.focus();
                  }}
                  className="-mr-1 rounded p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <X aria-hidden className="size-4" />
                </button>
              ) : (
                <kbd
                  aria-hidden
                  className="rounded border px-1.5 font-mono text-[11px] text-muted-foreground"
                >
                  /
                </kbd>
              )}
            </label>
            <ManufacturerPicker
              className="h-9 w-56"
              ariaLabel="Filter by manufacturer"
              placeholder="All manufacturers"
              value={search.manufacturer ?? null}
              extra={[{ id: 'none', name: 'No manufacturer' }]}
              onChange={(manufacturer) =>
                update({ manufacturer: manufacturer ?? undefined })
              }
            />
            {filtered && (!view || search.manufacturer) && (
              <Button
                variant="ghost"
                size="sm"
                // In a view, only what narrows it goes; the view stays.
                onClick={() =>
                  update(
                    view
                      ? { q: undefined, manufacturer: undefined }
                      : {
                          q: undefined,
                          status: undefined,
                          issue: undefined,
                          manufacturer: undefined,
                        },
                  )
                }
              >
                Clear filters
              </Button>
            )}
            <span
              className="ml-auto flex items-center gap-2 text-sm text-muted-foreground"
              aria-live="polite"
            >
              {(stale || refreshing) && (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              )}
              {stale
                ? 'Searching…'
                : list.data &&
                  `Showing ${formatCount(items.length)} of ${formatCount(total)}`}
            </span>
          </div>

          {/* Scrolls sideways on narrow screens instead of pushing the page wider. */}
          <div className="overflow-x-auto">
            <Table className="min-w-[52rem]">
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <SortableHead
                    sort="name"
                    search={search}
                    onSort={toggleSort}
                    className="pl-4"
                  >
                    Product
                  </SortableHead>
                  <TableHead>Manufacturer</TableHead>
                  {SHOP_TYPES.map((type) => (
                    <SortableHead
                      key={type}
                      sort={type}
                      search={search}
                      onSort={toggleSort}
                      numeric
                    >
                      <div>{SHOP_TYPE_LABELS[type]}</div>
                      <div className="font-normal text-muted-foreground">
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
                  <TableHead className="pr-4">
                    {admin ? 'Can be bought in' : 'Can be bought in your shops'}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <ProductRows
                items={items}
                shopCounts={shopCounts}
                // After a failed page, wait for Retry rather than asking
                // again; and never load more of the old search while the new
                // one's first page loads.
                hasMore={
                  list.hasNextPage && !list.isFetchNextPageError && !stale
                }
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

          {items.length > 0 && !stale && (
            <p
              className="flex items-center justify-center gap-2 border-t px-4 py-3 text-sm text-muted-foreground"
              aria-live="polite"
            >
              {list.isFetchingNextPage && (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              )}
              {refreshFailed ? (
                <span className="text-destructive">
                  Couldn’t refresh the list.{' '}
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
                  Couldn’t load more.{' '}
                  <RetryButton onClick={() => void list.fetchNextPage()} />
                </span>
              ) : list.hasNextPage ? (
                'More load as you scroll'
              ) : (
                'That’s all of them'
              )}
            </p>
          )}
        </section>
      </div>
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
  shopCounts,
  hasMore,
  loadMore,
  empty,
}: {
  items: ProductListItem[];
  shopCounts: Record<ShopType, number> | undefined;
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
            colSpan={7}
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
          shopCounts={shopCounts}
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
  shopCounts,
  index,
  measure,
}: {
  product: ProductListItem;
  shopCounts: Record<ShopType, number> | undefined;
  index: number;
  measure: (element: Element | null) => void;
}) {
  const navigate = useNavigate();
  const title = listTitle(product);
  return (
    <TableRow
      data-index={index}
      ref={measure}
      // The whole row opens the product; the title is its link, for the
      // keyboard and for opening in a new tab.
      className="group cursor-pointer"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button')) return;
        // Not when selecting text to copy (a SKU, say).
        if (window.getSelection()?.toString()) return;
        // ⌘ or Ctrl opens a new tab, as on the title link.
        if (event.metaKey || event.ctrlKey || event.shiftKey) {
          window.open(productHref(product.id), '_blank', 'noopener');
          return;
        }
        void navigate({
          to: '/products/$productId',
          params: { productId: product.id },
        });
      }}
      // The middle button opens a new tab too.
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        if ((event.target as HTMLElement).closest('a, button')) return;
        window.open(productHref(product.id), '_blank', 'noopener');
      }}
    >
      {/* The title takes the room the other columns leave, cut with "…". */}
      <TableCell className="w-full max-w-0 min-w-40 pl-4">
        <div className="flex items-center gap-3">
          {/* The main image's thumbnail; a blank square without one. */}
          <div className="size-10 shrink-0 overflow-hidden rounded-lg border bg-muted">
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
              className="block truncate font-medium underline-offset-3 group-hover:underline"
            >
              {title}
            </Link>
            <div className="truncate font-mono text-xs text-muted-foreground">
              {product.sku}
              {product.inKontor !== null && (
                <span
                  className="ml-2 font-sans"
                  title={
                    product.inKontor
                      ? 'From Kontor (read-only here)'
                      : 'From Kontor, which no longer has it'
                  }
                >
                  · Kontor{product.inKontor ? '' : ' (removed)'}
                </span>
              )}
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell
        className="max-w-40 truncate"
        title={product.manufacturerName ?? undefined}
      >
        {product.manufacturerName ?? (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      {SHOP_TYPES.map((type) => (
        <TableCell
          key={type}
          className={cn(
            'text-right tabular-nums',
            product.prices[type] === null &&
              'text-[13px] text-amber-700 dark:text-amber-400',
          )}
        >
          {formatAmount(product.prices[type])}
        </TableCell>
      ))}
      <TableCell className="text-right">
        <Stock stock={product.stock} />
      </TableCell>
      <TableCell className="pr-4">
        {shopCounts && <BuyableIn product={product} counts={shopCounts} />}
      </TableCell>
    </TableRow>
  );
}

/**
 * How many shops can sell the product ("All 10", "8 of 10", "None"), and a
 * tag per shop type, crossed out (with the reason on hover) where it can't.
 */
function BuyableIn({
  product,
  counts,
}: {
  product: ProductListItem;
  counts: Record<ShopType, number>;
}) {
  const states = sellStates(product);
  const { buyable, total } = buyableShops(states, counts);
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <span
        className={cn(
          'min-w-14 text-[13px] font-medium tabular-nums',
          !product.active
            ? 'text-muted-foreground'
            : buyable === 0
              ? 'text-destructive'
              : buyable === total
                ? 'text-green-700 dark:text-green-400'
                : 'text-amber-700 dark:text-amber-400',
        )}
      >
        {total === 0
          ? 'No shops'
          : !product.active
            ? 'Inactive'
            : buyable === 0
              ? 'None'
              : buyable === total
                ? `All ${formatCount(total)}`
                : `${formatCount(buyable)} of ${formatCount(total)}`}
      </span>
      {SHOP_TYPES.filter((type) => counts[type] > 0).map((type) => {
        const state = states[type];
        const ok = state === 'buyable';
        const where = `${formatQuantity(counts[type], `${SHOP_TYPE_LABELS[type]} shop`)}`;
        return (
          <span
            key={type}
            title={
              ok
                ? `Can be bought in ${where}`
                : `${SELL_STATE_LABELS[state]}: not in ${where}`
            }
            className={cn(
              'rounded-full px-1.5 text-[11px] font-medium',
              ok
                ? 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400'
                : 'bg-muted text-muted-foreground/70 line-through',
            )}
          >
            {SHOP_TYPE_LABELS[type]}
            {counts[type] > 1 && ` ×${counts[type]}`}
            {!ok && (
              <span className="sr-only">
                {' '}
                ({SELL_STATE_LABELS[state].toLowerCase()})
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

/** A column header that sorts the list by it; a second click reverses. */
function SortableHead({
  sort,
  search,
  onSort,
  numeric,
  className,
  children,
}: {
  sort: Sort;
  search: ListSearch;
  onSort: (sort: Sort) => void;
  numeric?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const active = (search.sort ?? 'name') === sort;
  const desc = search.dir === 'desc';
  const Icon = !active ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
  return (
    <TableHead
      className={cn('text-xs', numeric && 'text-right', className)}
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

/** The product's own page, for opening it in a new tab. */
function productHref(id: string) {
  return `/products/${encodeURIComponent(id)}`;
}

/** The stock, with a dot: red when none is left, amber when low. */
function Stock({ stock }: { stock: number }) {
  const tone =
    stock <= 0
      ? { text: 'text-destructive', dot: 'bg-destructive' }
      : stock <= LOW_STOCK
        ? { text: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500' }
        : { text: '', dot: 'bg-green-600' };
  return (
    <span
      title={
        stock === 0
          ? 'Out of stock'
          : stock > 0 && stock <= LOW_STOCK
            ? 'Low stock'
            : undefined
      }
      className={cn('inline-flex items-center gap-1.5 tabular-nums', tone.text)}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', tone.dot)} />
      {stock < 0 ? `Oversold by ${formatCount(-stock)}` : formatCount(stock)}
      {/* Not by colour alone. */}
      {stock === 0 ? (
        <span className="sr-only"> (out of stock)</span>
      ) : stock > 0 && stock <= LOW_STOCK ? (
        <span className="sr-only"> (low stock)</span>
      ) : null}
    </span>
  );
}
