import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';

export const Route = createFileRoute('/_app/products/new')({
  component: NewProductPage,
});

function NewProductPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="New product" />
      <ProductForm />
    </div>
  );
}
