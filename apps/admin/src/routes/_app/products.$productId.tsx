import { useSuspenseQuery } from '@tanstack/react-query';
import { type Product, productText } from '@ecomshop/shared';
import { Link, createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';
import { ProductImages } from '@/components/products/product-images';
import { loadOrNotFound, productQuery } from '@/lib/catalog';
import { loadAllCategories } from '@/lib/categories';
import { productImagesQuery } from '@/lib/product-images';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/products/$productId')({
  // Always fresh, not from the cache: the form saves every field, so an
  // old copy would write old values (e.g. stock) back.
  // The images too, fetched alongside; the loader's data stays the product
  // (the breadcrumb reads it).
  loader: ({ params }) =>
    loadOrNotFound(async () => {
      const [product] = await Promise.all([
        queryClient.fetchQuery({
          ...productQuery(params.productId),
          staleTime: 0,
        }),
        queryClient.fetchQuery({
          ...productImagesQuery(params.productId),
          staleTime: 0,
        }),
        // For the Categories card.
        loadAllCategories(),
      ]);
      return product;
    }),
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
    crumb: (data) => productText(data as Product, 'b2c').name,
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
      <ProductImages key={`images-${product.id}`} productId={product.id} />
      <ProductForm key={product.id} product={product} />
    </div>
  );
}
