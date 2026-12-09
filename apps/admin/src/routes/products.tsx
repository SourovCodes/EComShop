import { useState } from 'react';
import {
  PRICES_INCLUDE_VAT,
  SHOP_TYPES,
  type ShopType,
} from '@ecomshop/shared/constants';
import { createFileRoute } from '@tanstack/react-router';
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
import { sampleProducts, sampleShops } from '@/data/sample-products';
import { formatChf, formatCount } from '@/lib/format';

export const Route = createFileRoute('/products')({
  component: ProductsPage,
});

const LOW_STOCK = 20;
const SHOP_TYPE_LABELS: Record<ShopType, string> = {
  b2c: 'B2C',
  b2b: 'B2B',
  edu: 'Edu',
};
const shopNames = new Map(sampleShops.map((shop) => [shop.id, shop.name]));

function ProductsPage() {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const products = sampleProducts.filter(
    (product) =>
      product.name.toLowerCase().includes(query) ||
      product.sku.toLowerCase().includes(query),
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
        <p className="text-sm text-muted-foreground">
          {query
            ? `${products.length} of ${sampleProducts.length} products shown.`
            : `${sampleProducts.length} products, shared by all shops.`}{' '}
          Sample data for now.
        </p>
      </div>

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
              <TableHead>Active in</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <div className="font-medium">{product.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {product.sku}
                  </div>
                </TableCell>
                {SHOP_TYPES.map((type) => (
                  <TableCell key={type} className="text-right tabular-nums">
                    {formatChf(product.prices[type])}
                  </TableCell>
                ))}
                <TableCell className="text-right">
                  <StockBadge stock={product.stock} />
                </TableCell>
                <TableCell>
                  {product.shopIds.length === 0 ? (
                    <span className="text-sm text-muted-foreground">
                      No shop
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {product.shopIds.map((id) => {
                        const name = shopNames.get(id);
                        return name ? (
                          <Badge key={id} variant="outline">
                            {name}
                          </Badge>
                        ) : (
                          <Badge
                            key={id}
                            variant="ghost"
                            className="text-muted-foreground"
                            title={`No shop with id ${id}`}
                          >
                            Unknown shop
                          </Badge>
                        );
                      })}
                    </div>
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
                  No products match “{search.trim()}”.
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
