import { adminsOnly } from '@/lib/access';
import { createFileRoute } from '@tanstack/react-router';
import { shopTypeCountsQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { loadAllCategories } from '@/lib/categories';
import { ProductForm } from '@/components/products/product-form';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export const Route = createFileRoute('/_app/products/new')({
  beforeLoad: adminsOnly,
  // For the Categories card and "Can it be bought?".
  loader: () =>
    Promise.all([
      loadAllCategories(),
      queryClient.ensureQueryData(shopTypeCountsQuery()),
    ]),
  staticData: { section: 'products', crumb: 'New product' },
  component: NewProductPage,
});

function NewProductPage() {
  return (
    <ProductForm
      images={
        <Card>
          <CardHeader>
            <CardTitle>Images</CardTitle>
            <CardDescription>
              You can add images once the product is created: its page opens
              then.
            </CardDescription>
          </CardHeader>
        </Card>
      }
    />
  );
}
