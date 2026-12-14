import {
  ORDER_STATUS_STEPS,
  type Address,
  type Order,
  type OrderStatus,
  type OrderStatusData,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/components/forms/save-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { formatChf, formatDateTime } from '@/lib/format';
import {
  ORDER_ACTIONS,
  ORDER_STATUS_LABELS,
  orderQuery,
  setOrderStatus,
} from '@/lib/orders';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge
      variant={
        status === 'paid'
          ? 'default'
          : status === 'shipped'
            ? 'secondary'
            : status === 'cancelled'
              ? 'destructive'
              : 'outline'
      }
    >
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}

function AddressBlock({
  title,
  address,
  children,
}: {
  title: string;
  address: Address;
  children?: React.ReactNode;
}) {
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <address className="text-sm not-italic">
        {address.company && <div>{address.company}</div>}
        <div>
          {address.firstName} {address.lastName}
        </div>
        <div>{address.street}</div>
        {address.street2 && <div>{address.street2}</div>}
        <div>
          {address.country}-{address.postcode} {address.city}
        </div>
        {address.phone && <div>{address.phone}</div>}
        {children}
      </address>
    </section>
  );
}

/** One order in the side panel: what to send where, and the shop's steps. */
export function OrderPanel({ shopId, id }: { shopId: string; id: string }) {
  const { data, error, isPending } = useQuery(orderQuery(shopId, id));
  const [saving, setSaving] = useState(false);

  if (isPending) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (error) {
    return (
      <SheetHeader>
        <SheetTitle>Couldn’t load the order</SheetTitle>
        <SheetDescription>{errorMessage(error)}</SheetDescription>
      </SheetHeader>
    );
  }
  const order: Order = data;

  async function step(status: OrderStatusData['status']) {
    const confirm = ORDER_ACTIONS[status].confirm?.(order);
    if (confirm && !window.confirm(confirm)) return;
    setSaving(true);
    try {
      await setOrderStatus(shopId, id, status);
      toast.success(`Order ${order.number}: ${ORDER_STATUS_LABELS[status]}`);
    } catch (error_) {
      toast.error(errorMessage(error_));
    } finally {
      setSaving(false);
    }
  }

  const steps = ORDER_STATUS_STEPS[order.status].filter(
    (status): status is OrderStatusData['status'] =>
      status === 'shipped' || status === 'cancelled',
  );
  const dates = [
    order.paidAt && `Paid ${formatDateTime(order.paidAt)}`,
    order.shippedAt && `Shipped ${formatDateTime(order.shippedAt)}`,
    order.cancelledAt && `Cancelled ${formatDateTime(order.cancelledAt)}`,
  ].filter(Boolean);

  return (
    <>
      <SheetHeader>
        <SheetTitle>Order {order.number}</SheetTitle>
        <SheetDescription>
          {order.organizationName} · placed {formatDateTime(order.createdAt)}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-6">
        <div className="space-y-3 rounded-lg border p-3">
          <OrderStatusBadge status={order.status} />
          {dates.length > 0 && (
            <p className="text-sm text-muted-foreground">{dates.join(' · ')}</p>
          )}
          {order.status === 'pending' && (
            <p className="text-sm text-muted-foreground">
              The customer hasn’t paid yet. Don’t send anything; the order is
              cancelled by itself if they don’t pay.
            </p>
          )}
          {steps.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {steps.map((status) => (
                <Button
                  key={status}
                  variant={status === 'shipped' ? 'default' : 'outline'}
                  disabled={saving}
                  onClick={() => void step(status)}
                >
                  {ORDER_ACTIONS[status].label}
                </Button>
              ))}
            </div>
          )}
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Products</h3>
          <ul className="divide-y rounded-lg border text-sm">
            {order.lines.map((line) => (
              <li key={line.sku} className="flex gap-3 p-3">
                <span className="w-10 shrink-0 font-medium tabular-nums">
                  {line.quantity} ×
                </span>
                <span className="min-w-0 flex-1">
                  {line.name}
                  <span className="block text-xs text-muted-foreground">
                    {line.sku} · {formatChf(line.unitPrice)} each
                  </span>
                </span>
                <span className="tabular-nums">{formatChf(line.total)}</span>
              </li>
            ))}
            <li className="flex justify-between p-3 text-muted-foreground">
              <span>Shipping</span>
              <span className="tabular-nums">{formatChf(order.shipping)}</span>
            </li>
            <li className="flex justify-between p-3 font-medium">
              <span>
                Total{' '}
                <span className="font-normal text-muted-foreground">
                  {order.pricesIncludeVat ? 'incl. VAT' : 'excl. VAT'}
                </span>
              </span>
              <span className="tabular-nums">{formatChf(order.total)}</span>
            </li>
          </ul>
        </section>

        <AddressBlock
          title={`Send to: ${order.delivery.name}`}
          address={{
            ...order.delivery,
            company: order.delivery.company || order.organizationName,
          }}
        />
        <AddressBlock
          title="Invoice to"
          address={{
            ...order.billing,
            company: order.billing.company || order.organizationName,
          }}
        >
          <div>{order.billing.email}</div>
        </AddressBlock>

        <section className="space-y-1 text-sm">
          <h3 className="font-medium">Ordered by</h3>
          <div>{order.customerName}</div>
          <a
            className="underline underline-offset-3"
            href={`mailto:${order.customerEmail}`}
          >
            {order.customerEmail}
          </a>
          {order.reference && (
            <div className="text-muted-foreground">
              Their reference: {order.reference}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
