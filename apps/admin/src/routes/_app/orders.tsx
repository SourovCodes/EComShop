import { Link, createFileRoute } from '@tanstack/react-router';
import { Construction } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';

export const Route = createFileRoute('/_app/orders')({
  staticData: { crumb: 'Orders' },
  component: OrdersPage,
});

/** Orders aren't built yet: the shops take them on WordPress for now. */
function OrdersPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description="Customer orders from the shops."
        actions={<Badge variant="secondary">Not implemented yet</Badge>}
      />
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Construction className="size-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Orders are coming soon</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            This page isn’t implemented yet. Until our storefront is ready,
            orders are handled on the shops’ WordPress sites; then you’ll see
            and manage them here.
          </p>
        </div>
        <Link to="/" className={buttonVariants({ variant: 'outline' })}>
          Back to the dashboard
        </Link>
      </div>
    </div>
  );
}
