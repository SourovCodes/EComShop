import { Link, createFileRoute } from '@tanstack/react-router';
import { displayDomain } from '@ecomshop/shared';
import { PageHeader } from '@/components/layout/page-header';
import { ShopForm } from '@/components/shops/shop-form';
import { useSampleData } from '@/data/sample-store';

export const Route = createFileRoute('/_app/shops/$shopId')({
  component: EditShopPage,
});

function EditShopPage() {
  const { shopId } = Route.useParams();
  const shop = useSampleData().shops.find((s) => s.id === shopId);

  if (!shop) {
    return (
      <PageHeader
        title="Shop not found"
        description={
          <Link to="/shops" className="underline">
            Back to shops
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title={shop.name} description={displayDomain(shop.domain)} />
      {/* key: start fresh if the URL switches to another shop */}
      <ShopForm key={shop.id} shop={shop} />
    </div>
  );
}
