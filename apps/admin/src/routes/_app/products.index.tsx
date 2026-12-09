import { PRICES_INCLUDE_VAT, SHOP_TYPES } from '@ecomshop/shared/constants';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import {
  type Issue,
  type ListSearch,
  LOW_STOCK,
  type Sort,
  type Status,
  filterProducts,
  listTitle,
  rememberListSearch,
  pageOf,
  parseListSearch,
  sortProducts,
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
import { productsQuery } from '@/lib/catalog';
import { formatChf, formatCount, formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/products/')({
  // Search, filters, sorting and page live in the URL (see product-list.ts).
  validateSearch: parseListSearch,
  loader: () => queryClient.ensureQueryData(productsQuery()),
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
  const { data: allProducts } = useSuspenseQuery(productsQuery());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  useEffect(() => rememberListSearch(search), [search]);

  const matching = sortProducts(filterProducts(allProducts, search), search);
  const shown = pageOf(matching, search.page);
  const filtered = Boolean(search.q?.trim() || search.status || search.issue);
  const activeCount = allProducts.filter((p) => p.active).length;

  /** Changes the list's search params; anything but paging starts at page 1. */
  const update = (change: Partial<ListSearch>) =>
    void navigate({
      search: (prev) =>
        parseListSearch({
          ...prev,
          page: undefined,
          ...change,
        } as Record<string, unknown>),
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
          `${formatQuantity(allProducts.length, 'product')}, ${formatCount(activeCount)} active` +
          (filtered ? ` · ${formatCount(matching.length)} shown` : '') +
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
          <TableBody>
            {shown.items.map((product) => {
              const title = listTitle(product);
              return (
                <TableRow key={product.id}>
                  {/* Long titles are cut with "…" so the prices stay in view. */}
                  <TableCell className="max-w-80 min-w-48">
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
                  </TableCell>
                  {SHOP_TYPES.map((type) => (
                    <TableCell
                      key={type}
                      className={cn(
                        'text-right tabular-nums',
                        product.prices[type] === null &&
                          'text-muted-foreground',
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
                      <Badge
                        variant="outline"
                        className="text-muted-foreground"
                      >
                        Inactive
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {matching.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="h-24 text-center text-muted-foreground"
                >
                  {filtered
                    ? 'No products match these filters.'
                    : 'No products yet.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {matching.length > 0 && (
        <nav
          aria-label="Pages"
          className="flex items-center justify-between gap-4 text-sm text-muted-foreground"
        >
          <span>
            {formatCount(shown.from)}–{formatCount(shown.to)} of{' '}
            {formatCount(matching.length)}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={shown.page <= 1}
              onClick={() =>
                void navigate({
                  search: (prev) =>
                    parseListSearch({ ...prev, page: shown.page - 1 }),
                  resetScroll: true,
                })
              }
            >
              <ChevronLeft />
              Previous
            </Button>
            <span className="tabular-nums">
              Page {formatCount(shown.page)} of {formatCount(shown.pages)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={shown.page >= shown.pages}
              onClick={() =>
                void navigate({
                  search: (prev) =>
                    parseListSearch({ ...prev, page: shown.page + 1 }),
                  resetScroll: true,
                })
              }
            >
              Next
              <ChevronRight />
            </Button>
          </div>
        </nav>
      )}
    </div>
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
