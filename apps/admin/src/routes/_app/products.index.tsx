import { useState } from 'react';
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
import { ArchiveButton } from '@/components/catalog/archive-button';
import { ListViewSwitch } from '@/components/catalog/list-view-switch';
import {
  productsQuery,
  setProductArchived,
  shopsQuery,
  validateListSearch,
} from '@/lib/catalog';
import { queryClient } from '@/lib/query-client';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { formatChf, formatCount, formatQuantity } from '@/lib/format';

export const Route = createFileRoute('/_app/products/')({
  validateSearch: validateListSearch,
  loaderDeps: ({ search }) => ({ view: search.view ?? 'active' }),
  loader: ({ deps }) =>
    Promise.all([
      queryClient.ensureQueryData(productsQuery(deps.view)),
      queryClient.ensureQueryData(shopsQuery()),
      queryClient.ensureQueryData(shopsQuery('archived')),
    ]),
  component: ProductsPage,
});

const LOW_STOCK = 20;

function ProductsPage() {
  const view = Route.useSearch().view ?? 'active';
  const archived = view === 'archived';
  const { data: allProducts } = useSuspenseQuery(productsQuery(view));
  const { data: shops } = useSuspenseQuery(shopsQuery());
  const { data: archivedShops } = useSuspenseQuery(shopsQuery('archived'));
  const shopNames = new Map([
    ...shops.map((shop) => [shop.id, shop.name] as const),
    ...archivedShops.map(
      (shop) => [shop.id, `${shop.name} (archived)`] as const,
    ),
  ]);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const products = allProducts.filter(
    (product) =>
      product.name.toLowerCase().includes(query) ||
      product.sku.toLowerCase().includes(query),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description={
          query
            ? `${products.length} of ${allProducts.length} products shown.`
            : archived
              ? `${formatQuantity(allProducts.length, 'archived product')}: hidden until restored.`
              : `${formatQuantity(allProducts.length, 'product')}, shared by all shops.`
        }
        actions={
          <Link to="/products/new" className={buttonVariants()}>
            <Plus />
            New product
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <ListViewSwitch to="/products" view={view} />
        <Input
          type="search"
          placeholder="Search by name or SKU"
          aria-label="Search products"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="max-w-xs"
        />
      </div>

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
              {archived && <TableHead className="sr-only">Actions</TableHead>}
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
                    {product.name}
                  </Link>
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
                {archived && (
                  <TableCell className="text-right">
                    <ArchiveButton
                      archived
                      size="sm"
                      what={`the product “${product.name}”`}
                      onChange={() => setProductArchived(product.id, false)}
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
            {products.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={archived ? 7 : 6}
                  className="h-24 text-center text-muted-foreground"
                >
                  {query
                    ? `No products match “${search.trim()}”.`
                    : archived
                      ? 'No archived products.'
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
