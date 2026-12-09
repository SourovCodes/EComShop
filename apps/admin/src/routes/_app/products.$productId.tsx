import { Link, createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';
import { useSampleData } from '@/data/sample-store';

export const Route = createFileRoute('/_app/products/$productId')({
  component: EditProductPage,
});

function EditProductPage() {
  const { productId } = Route.useParams();
  const product = useSampleData().products.find((p) => p.id === productId);

  if (!product) {
    return (
      <PageHeader
        title="Product not found"
        description={
          <Link to="/products" className="underline">
            Back to products
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title={product.name} description={product.sku} />
      {/* key: start fresh if the URL switches to another product */}
      <ProductForm key={product.id} product={product} />
    </div>
  );
}
