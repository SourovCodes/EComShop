import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { displayDomain, type Shop } from '@ecomshop/shared';
import { PageHeader } from '@/components/layout/page-header';
import { ShopForm } from '@/components/shops/shop-form';
import { WordPressConnectionCard } from '@/components/shops/wordpress-connection';
import { isAdmin, useAdmin } from '@/lib/access';
import { loadOrNotFound, shopQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { wordpressConnectionQuery } from '@/lib/wordpress';

export const Route = createFileRoute('/_app/shops/$shopId')({
  // Always fresh, not from the cache: the form saves every field, so an
  // old copy would write old values back.
  loader: ({ params, context }) => {
    // Not waited for: the card shows Loading… if it's slower than the shop.
    if (isAdmin(context.admin)) {
      void queryClient.prefetchQuery(wordpressConnectionQuery(params.shopId));
    }
    return loadOrNotFound(() =>
      queryClient.fetchQuery({ ...shopQuery(params.shopId), staleTime: 0 }),
    );
  },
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
    crumb: (data) => (data as Shop).name,
  },
  component: EditShopPage,
});

function EditShopPage() {
  const { shopId } = Route.useParams();
  const { data: shop } = useSuspenseQuery(shopQuery(shopId));
  const admin = isAdmin(useAdmin());

  return (
    <div className="space-y-6">
      <PageHeader
        title={shop.name}
        description={<>{displayDomain(shop.domain) ?? <i>No domain</i>}</>}
      />
      {/* key: start fresh if the URL switches to another shop */}
      <ShopForm key={shop.id} shop={shop} />
      {/* Admins only: the keys can change the shop's products there. */}
      {admin && <WordPressConnectionCard key={shop.id} shopId={shop.id} />}
    </div>
  );
}
