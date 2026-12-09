import { createFileRoute } from '@tanstack/react-router';
import { shopsQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { PageHeader } from '@/components/layout/page-header';
import { ShopForm } from '@/components/shops/shop-form';

export const Route = createFileRoute('/_app/shops/new')({
  loader: () => queryClient.ensureQueryData(shopsQuery()),
  staticData: { section: 'shops', crumb: 'New shop' },
  component: NewShopPage,
});

function NewShopPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="New shop" />
      <ShopForm />
    </div>
  );
}
