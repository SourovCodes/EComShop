import { ORDER_STATUSES } from '@ecomshop/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { SearchIcon, ShoppingCartIcon } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/components/forms/save-error';
import { PageHeader } from '@/components/layout/page-header';
import { OrderPanel, OrderStatusBadge } from '@/components/orders/order-panel';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { shopChoicesQuery } from '@/lib/categories';
import { formatChf, formatDateTime, formatQuantity } from '@/lib/format';
import {
  ORDER_STATUS_LABELS,
  ordersQuery,
  type OrderStatusFilter,
} from '@/lib/orders';
import { queryClient } from '@/lib/query-client';
import { useDebouncedValue } from '@/lib/use-debounced-value';

type Search = { shop?: string; status?: OrderStatusFilter; open?: string };

const STATUS_ITEMS = [
  { value: 'all', label: 'Every status' },
  ...ORDER_STATUSES.map((status) => ({
    value: status,
    label: ORDER_STATUS_LABELS[status],
  })),
];

export const Route = createFileRoute('/_app/orders')({
  // ?shop=<id> (else the first by name), ?status=, ?open=<order>.
  validateSearch: (search: Record<string, unknown>): Search => ({
    shop: typeof search.shop === 'string' ? search.shop : undefined,
    status: STATUS_ITEMS.some((item) => item.value === search.status)
      ? (search.status as OrderStatusFilter)
      : undefined,
    open: typeof search.open === 'string' ? search.open : undefined,
  }),
  loader: () => queryClient.ensureQueryData(shopChoicesQuery()),
  staticData: { crumb: 'Orders' },
  component: OrdersPage,
});

/** A shop's orders, newest first: what was paid and has to be sent. */
function OrdersPage() {
  const shops = Route.useLoaderData().items;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const shop = shops.find((each) => each.id === search.shop) ?? shops[0];
  const status = search.status ?? 'all';
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), 300);
  const { data, error } = useQuery({
    ...ordersQuery(shop?.id ?? '', status, q),
    enabled: shop !== undefined,
    placeholderData: keepPreviousData,
  });
  const shopItems = shops.map((each) => ({ value: each.id, label: each.name }));

  if (!shop) {
    return (
      <div className="space-y-6">
        <PageHeader title="Orders" />
        <p className="text-sm text-muted-foreground">
          There is no shop yet. Orders come from a shop’s storefront.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description="What customers ordered in a shop. Paid orders are yours to send; then mark them shipped."
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={shopItems}
          value={shop.id}
          onValueChange={(value) => {
            if (value) {
              void navigate({ search: { shop: String(value), status } });
            }
          }}
        >
          <SelectTrigger aria-label="Shop" className="min-w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {shopItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={STATUS_ITEMS}
          value={status}
          onValueChange={(value) => {
            void navigate({
              search: { shop: shop.id, status: value as OrderStatusFilter },
            });
          }}
        >
          <SelectTrigger aria-label="Status" className="min-w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search orders"
            placeholder="Number, organization or name"
            className="w-64 pl-8"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(error)}
        </p>
      ) : !data ? null : data.items.length === 0 ? (
        <div className="flex h-32 max-w-3xl flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-sm text-muted-foreground">
          <ShoppingCartIcon className="size-5" />
          {q || status !== 'all'
            ? 'No order matches.'
            : `Nobody has ordered in ${shop.name} yet.`}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Placed</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((order) => (
                  <TableRow
                    key={order.id}
                    className="cursor-pointer"
                    onClick={() =>
                      void navigate({
                        search: (prev) => ({ ...prev, open: order.id }),
                      })
                    }
                  >
                    <TableCell className="font-medium">
                      <button
                        type="button"
                        className="text-left underline-offset-3 hover:underline"
                      >
                        {order.number}
                      </button>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {order.organizationName} · {order.customerName}
                      </span>
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={order.status} />
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                      {formatDateTime(order.createdAt)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatChf(order.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-sm text-muted-foreground">
            {data.nextOffset === null
              ? formatQuantity(data.total, 'order', 'orders')
              : `The first ${data.items.length} of ${data.total}. Search to find the others.`}
          </p>
        </>
      )}

      <Sheet
        open={search.open !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            void navigate({
              search: (prev) => ({ ...prev, open: undefined }),
            });
          }
        }}
      >
        <SheetContent className="overflow-y-auto">
          {search.open && (
            <OrderPanel key={search.open} shopId={shop.id} id={search.open} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
