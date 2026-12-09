import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { displayDomain } from '@ecomshop/shared';
import { ArchiveButton } from '@/components/catalog/archive-button';
import { PageHeader } from '@/components/layout/page-header';
import { ShopForm } from '@/components/shops/shop-form';
import { Badge } from '@/components/ui/badge';
import {
  loadOrNotFound,
  setShopArchived,
  shopQuery,
  shopsQuery,
} from '@/lib/catalog';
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
  component: EditShopPage,
});

function EditShopPage() {
  const { shopId } = Route.useParams();
  const { data: shop } = useSuspenseQuery(shopQuery(shopId));
  const archived = shop.archivedAt !== null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={shop.name}
        description={
          <>
            {displayDomain(shop.domain)}
            {archived && (
              <Badge variant="secondary" className="ml-2">
                Archived
              </Badge>
            )}
          </>
        }
        actions={
          <ArchiveButton
            archived={archived}
            what={`the shop “${shop.name}”`}
            onChange={(archive) => setShopArchived(shop.id, archive)}
          />
        }
      />
      {/* key: start fresh if the URL switches to another shop */}
      <ShopForm key={shop.id} shop={shop} />
    </div>
  );
}
