import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import { ShopForm } from '@/components/shops/shop-form';

export const Route = createFileRoute('/_app/shops/new')({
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
