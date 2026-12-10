import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/page-header';
import { loadAllCategories } from '@/lib/categories';
import { ProductForm } from '@/components/products/product-form';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export const Route = createFileRoute('/_app/products/new')({
  // For the Categories card.
  loader: () => loadAllCategories(),
  staticData: { section: 'products', crumb: 'New product' },
  component: NewProductPage,
});

function NewProductPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="New product" />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Images</CardTitle>
          <CardDescription>
            Save the product first, then open it again to add images.
          </CardDescription>
        </CardHeader>
      </Card>
      <ProductForm />
    </div>
  );
}
