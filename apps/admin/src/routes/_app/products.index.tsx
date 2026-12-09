import { useState } from 'react';
import { productText } from '@ecomshop/shared';
import { cn } from '@/lib/utils';
import { PRICES_INCLUDE_VAT, SHOP_TYPES } from '@ecomshop/shared/constants';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { productsQuery } from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { formatChf, formatCount, formatQuantity } from '@/lib/format';

export const Route = createFileRoute('/_app/products/')({
  loader: () => queryClient.ensureQueryData(productsQuery()),
  component: ProductsPage,
});

const LOW_STOCK = 20;

function ProductsPage() {
  const { data: allProducts } = useSuspenseQuery(productsQuery());
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const products = allProducts.filter(
    (product) =>
      // Any version of the title matches.
      Object.values(product.name).some((name) =>
        name.toLowerCase().includes(query),
      ) || product.sku.toLowerCase().includes(query),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description={
          query
            ? `${products.length} of ${allProducts.length} products shown.`
            : `${formatQuantity(allProducts.length, 'product')}, ${allProducts.filter((p) => p.active).length} active.`
        }
        actions={
          <Link to="/products/new" className={buttonVariants()}>
            <Plus />
            New product
          </Link>
        }
      />

      <Input
        type="search"
        placeholder="Search by name or SKU"
        aria-label="Search products"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="max-w-xs"
      />

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              {SHOP_TYPES.map((type) => (
                <TableHead key={type} className="text-right">
                  <div>{SHOP_TYPE_LABELS[type]} price</div>
                  <div className="text-xs font-normal text-muted-foreground">
                    {PRICES_INCLUDE_VAT[type] ? 'incl. VAT' : 'excl. VAT'}
                  </div>
                </TableHead>
              ))}
              <TableHead className="text-right">Stock</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <Link
                    to="/products/$productId"
                    params={{ productId: product.id }}
                    className="font-medium hover:underline"
                  >
                    {productText(product, 'b2c').name}
                  </Link>
                  <div className="font-mono text-xs text-muted-foreground">
                    {product.sku}
                  </div>
                </TableCell>
                {SHOP_TYPES.map((type) => (
                  <TableCell
                    key={type}
                    className={cn(
                      'text-right tabular-nums',
                      product.prices[type] === null && 'text-muted-foreground',
                    )}
                  >
                    {formatChf(product.prices[type])}
                  </TableCell>
                ))}
                <TableCell className="text-right">
                  <StockBadge stock={product.stock} />
                </TableCell>
                <TableCell>
                  {product.active ? (
                    <Badge variant="secondary">Active</Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      Inactive
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {products.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="h-24 text-center text-muted-foreground"
                >
                  {query
                    ? `No products match “${search.trim()}”.`
                    : 'No products yet.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function StockBadge({ stock }: { stock: number }) {
  if (stock < 0)
    return (
      <Badge variant="destructive">Oversold by {formatCount(-stock)}</Badge>
    );
  if (stock === 0) return <Badge variant="destructive">Out of stock</Badge>;
  if (stock <= LOW_STOCK)
    return <Badge variant="secondary">{formatCount(stock)} left</Badge>;
  return <span className="tabular-nums">{formatCount(stock)}</span>;
}
