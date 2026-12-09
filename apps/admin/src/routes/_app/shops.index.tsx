import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { displayDomain } from '@ecomshop/shared';
import { PRICES_INCLUDE_VAT } from '@ecomshop/shared/constants';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { shopsQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { formatQuantity } from '@/lib/format';
import { PAYMENT_METHOD_LABELS, SHOP_TYPE_LABELS } from '@/lib/labels';

export const Route = createFileRoute('/_app/shops/')({
  loader: () => queryClient.ensureQueryData(shopsQuery()),
  staticData: { crumb: 'Shops' },
  component: ShopsPage,
});

function ShopsPage() {
  const { data: shops } = useSuspenseQuery(shopsQuery());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shops"
        description={`${formatQuantity(shops.length, 'shop')}.`}
        actions={
          <Link to="/shops/new" className={buttonVariants()}>
            <Plus />
            New shop
          </Link>
        }
      />

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Shop</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Payment methods</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shops.map((shop) => (
              <TableRow key={shop.id}>
                <TableCell>
                  <Link
                    to="/shops/$shopId"
                    params={{ shopId: shop.id }}
                    className="font-medium hover:underline"
                  >
                    {shop.name}
                  </Link>
                  <div className="font-mono text-xs text-muted-foreground">
                    {displayDomain(shop.domain)}
                  </div>
                </TableCell>
                <TableCell>
                  <div>{SHOP_TYPE_LABELS[shop.type]}</div>
                  <div className="text-xs text-muted-foreground">
                    Prices {PRICES_INCLUDE_VAT[shop.type] ? 'incl.' : 'excl.'}{' '}
                    VAT
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {shop.paymentMethods.map((method) => (
                      <Badge key={method} variant="outline">
                        {PAYMENT_METHOD_LABELS[method]}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {shops.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="h-24 text-center text-muted-foreground"
                >
                  No shops yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
