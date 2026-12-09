import { useSuspenseQuery } from '@tanstack/react-query';
import { type Product, productText } from '@ecomshop/shared';
import { Link, createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';
import { loadOrNotFound, productQuery, productsQuery } from '@/lib/catalog';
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
  staticData: {
    section: 'products',
    crumb: (data) => productText((data as [Product, Product[]])[0], 'b2c').name,
  },
  component: EditProductPage,
});

function EditProductPage() {
  const { productId } = Route.useParams();
  const { data: product } = useSuspenseQuery(productQuery(productId));

  return (
    <div className="space-y-6">
      <PageHeader
        title={productText(product, 'b2c').name}
        description={
          <>
            <span className="font-mono">{product.sku}</span>
          </>
        }
      />
      {/* key: start fresh if the URL switches to another product */}
      <ProductForm key={product.id} product={product} />
    </div>
  );
}
