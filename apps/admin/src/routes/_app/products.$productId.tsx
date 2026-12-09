import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { ArchiveButton } from '@/components/catalog/archive-button';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';
import { Badge } from '@/components/ui/badge';
import {
  loadOrNotFound,
  productQuery,
  productsQuery,
  setProductArchived,
  shopsQuery,
} from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/products/$productId')({
  loader: ({ params }) =>
    Promise.all([
      // Always fresh, not from the cache: the form saves every field, so
      // an old copy would write old values (e.g. stock) back.
      loadOrNotFound(() =>
        queryClient.fetchQuery({
          ...productQuery(params.productId),
          staleTime: 0,
        }),
      ),
      queryClient.ensureQueryData(productsQuery()),
      queryClient.ensureQueryData(shopsQuery()),
      queryClient.ensureQueryData(shopsQuery('archived')),
    ]),
  notFoundComponent: () => (
    <PageHeader
      title="Product not found"
      description={
        <Link to="/products" className="underline">
          Back to products
        </Link>
      }
    />
  ),
  component: EditProductPage,
});

function EditProductPage() {
  const { productId } = Route.useParams();
  const { data: product } = useSuspenseQuery(productQuery(productId));
  const archived = product.archivedAt !== null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={product.name}
        description={
          <>
            <span className="font-mono">{product.sku}</span>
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
            what={`the product “${product.name}”`}
            onChange={(archive) => setProductArchived(product.id, archive)}
          />
        }
      />
      {/* key: start fresh if the URL switches to another product */}
      <ProductForm key={product.id} product={product} />
    </div>
  );
}
