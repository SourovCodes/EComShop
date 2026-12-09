import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_app/orders')({
  staticData: { crumb: 'Orders' },
  component: OrdersPage,
});

function OrdersPage() {
  return (
    <div className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
      <p className="text-sm text-muted-foreground">
        Customer orders will appear here.
      </p>
    </div>
  );
}
