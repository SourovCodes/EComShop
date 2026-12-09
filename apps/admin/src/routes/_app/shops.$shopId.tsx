import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { displayDomain, type Shop } from '@ecomshop/shared';
import { PageHeader } from '@/components/layout/page-header';
import { ShopForm } from '@/components/shops/shop-form';
import { loadOrNotFound, shopQuery, shopsQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/shops/$shopId')({
  loader: ({ params }) =>
    Promise.all([
      // Always fresh, not from the cache: the form saves every field, so
      // an old copy would write old values (e.g. stock) back.
      loadOrNotFound(() =>
        queryClient.fetchQuery({ ...shopQuery(params.shopId), staleTime: 0 }),
      ),
      queryClient.ensureQueryData(shopsQuery()),
    ]),
  notFoundComponent: () => (
    <PageHeader
      title="Shop not found"
      description={
        <Link to="/shops" className="underline">
          Back to shops
        </Link>
      }
    />
  ),
  staticData: {
    section: 'shops',
    crumb: (data) => (data as [Shop, Shop[]])[0].name,
  },
  component: EditShopPage,
});

function EditShopPage() {
  const { shopId } = Route.useParams();
  const { data: shop } = useSuspenseQuery(shopQuery(shopId));

  return (
    <div className="space-y-6">
      <PageHeader
        title={shop.name}
        description={<>{displayDomain(shop.domain)}</>}
      />
      {/* key: start fresh if the URL switches to another shop */}
      <ShopForm key={shop.id} shop={shop} />
    </div>
  );
}
