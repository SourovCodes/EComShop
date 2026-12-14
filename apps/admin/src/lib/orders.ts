// A shop's orders: /shops/:shopId/orders, for admins and its managers.
import type {
  Order,
  OrderPage,
  OrderStatus,
  OrderStatusData,
} from '@ecomshop/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './api';
import { queryClient } from './query-client';

export type OrderStatusFilter = OrderStatus | 'all';

const path = (shopId: string) => `/shops/${encodeURIComponent(shopId)}/orders`;

/** The newest 100. */
export const ordersQuery = (
  shopId: string,
  status: OrderStatusFilter,
  q: string,
) =>
  queryOptions({
    queryKey: ['orders', shopId, 'list', status, q],
    queryFn: () =>
      api<OrderPage>(
        `${path(shopId)}?${new URLSearchParams({ status, q, limit: '100' })}`,
      ),
  });

export const orderQuery = (shopId: string, id: string) =>
  queryOptions({
    queryKey: ['orders', shopId, 'one', id],
    queryFn: () => api<Order>(`${path(shopId)}/${encodeURIComponent(id)}`),
  });

/** Marks a paid order shipped, or cancels one. */
export async function setOrderStatus(
  shopId: string,
  id: string,
  status: OrderStatusData['status'],
): Promise<void> {
  await api(`${path(shopId)}/${encodeURIComponent(id)}/status`, {
    method: 'PUT',
    body: { status },
  });
  await queryClient.invalidateQueries({ queryKey: ['orders', shopId] });
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Waiting for payment',
  paid: 'Paid, to send',
  shipped: 'Shipped',
  cancelled: 'Cancelled',
};

/** The steps the shop takes by hand; paying is Stripe's to report. */
export const ORDER_ACTIONS: Record<
  OrderStatusData['status'],
  { label: string; confirm?: (order: Order) => string }
> = {
  shipped: { label: 'Mark as shipped' },
  cancelled: {
    label: 'Cancel order',
    confirm: (order) =>
      order.paidAt
        ? 'Cancel this paid order? The money is not sent back from here: refund it in Stripe.'
        : 'Cancel this order? Its payment page is closed.',
  },
};
