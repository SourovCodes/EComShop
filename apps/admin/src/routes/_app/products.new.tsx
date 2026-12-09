import { createFileRoute } from '@tanstack/react-router';
import { productsQuery, shopsQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { PageHeader } from '@/components/layout/page-header';
import { ProductForm } from '@/components/products/product-form';

export const Route = createFileRoute('/_app/products/new')({
  loader: () =>
    Promise.all([
      queryClient.ensureQueryData(productsQuery()),
      queryClient.ensureQueryData(shopsQuery()),
      queryClient.ensureQueryData(shopsQuery('archived')),
    ]),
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
