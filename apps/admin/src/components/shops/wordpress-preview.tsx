import type {
  WordPressPreview,
  WordPressPreviewCategory,
  WordPressPreviewList,
  WordPressPreviewWooProduct,
} from '@ecomshop/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { errorMessage } from '@/components/forms/save-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatCount, formatDateTime } from '@/lib/format';
import { wordpressPreviewQuery } from '@/lib/wordpress';

/**
 * A side panel showing how the shop's products and categories would take
 * over its WooCommerce ones. It only reads: nothing changes on either side.
 */
export function WordPressPreviewSheet({
  shopId,
  open,
  onOpenChange,
}: {
  shopId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Takeover preview</SheetTitle>
          <SheetDescription>
            What sending from here would do in the WordPress shop: products
            matched by SKU, categories by their names from the top. This only
            reads; nothing changes here or in WordPress.
          </SheetDescription>
        </SheetHeader>
        {/* Mounted only while open, so each opening reads WooCommerce again. */}
        {open && <PreviewBody shopId={shopId} />}
      </SheetContent>
    </Sheet>
  );
}

function PreviewBody({ shopId }: { shopId: string }) {
  const query = useQuery(wordpressPreviewQuery(shopId));
  if (query.isPending) {
    return (
      <div className="space-y-2 px-4" aria-busy="true">
        <p className="text-sm text-muted-foreground">
          Reading WooCommerce’s products and categories… (a big shop takes a
          while)
        </p>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-6 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="space-y-3 px-4">
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(query.error)}
        </p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          <RefreshCwIcon />
          Try again
        </Button>
      </div>
    );
  }
  return (
    <Preview
      preview={query.data}
      refreshing={query.isFetching}
      onRefresh={() => void query.refetch()}
    />
  );
}

function Preview({
  preview,
  refreshing,
  onRefresh,
}: {
  preview: WordPressPreview;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { products, categories, warnings } = preview;
  return (
    <div className="space-y-4 px-4 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Read {formatDateTime(preview.fetchedAt)}</span>
        <Button
          variant="outline"
          size="sm"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RefreshCwIcon className={refreshing ? 'animate-spin' : undefined} />
          {refreshing ? 'Reading…' : 'Read again'}
        </Button>
      </div>
      {warnings.length > 0 && (
        <ul className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          {warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              {warning}
            </li>
          ))}
        </ul>
      )}
      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>
        <TabsContent value="products" className="space-y-6 pt-2">
          <Section
            title="Matched by SKU"
            list={products.matched}
            explain="Taken over: updated from here (title, texts, price, stock, pictures, categories)."
            head={['SKU', 'Here', 'In WooCommerce']}
            row={({ ours, woo }) => [
              <Sku key="sku" sku={ours.sku} />,
              <OurName key="ours" name={ours.name} active={ours.active} />,
              <WooName key="woo" product={woo} />,
            ]}
            rowKey={({ ours }) => ours.id}
          />
          <Section
            title="New in WooCommerce"
            list={products.toCreate}
            explain="No WooCommerce product has their SKU: they’d be created there."
            head={['SKU', 'Title']}
            row={(product) => [
              <Sku key="sku" sku={product.sku} />,
              <OurName
                key="name"
                name={product.name}
                active={product.active}
              />,
            ]}
            rowKey={(product) => product.id}
          />
          <Section
            title="Only in WooCommerce"
            list={products.unknown}
            explain="Their SKU isn’t one of ours (or they have none): left alone."
            head={['SKU', 'In WooCommerce']}
            row={(product) => [
              <Sku key="sku" sku={product.sku} />,
              <WooName key="woo" product={product} />,
            ]}
            rowKey={(product) => String(product.id)}
          />
        </TabsContent>
        <TabsContent value="categories" className="space-y-6 pt-2">
          <Section
            title="Matched by name"
            list={categories.matched}
            explain="Taken over: named and placed as here."
            head={['Category']}
            row={(category) => [<Path key="path" category={category} />]}
            rowKey={categoryKey}
          />
          <Section
            title="New in WooCommerce"
            list={categories.toCreate}
            explain="WooCommerce has none of these names in that place: they’d be created there."
            head={['Category']}
            row={(category) => [<Path key="path" category={category} />]}
            rowKey={categoryKey}
          />
          <Section
            title="Only in WooCommerce"
            list={categories.unknown}
            explain="Not one of ours: left alone."
            head={['Category']}
            row={(category) => [<Path key="path" category={category} />]}
            rowKey={categoryKey}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

const categoryKey = (category: WordPressPreviewCategory) =>
  category.id ?? `woo-${category.wooId}`;

function Section<T>({
  title,
  list,
  explain,
  head,
  row,
  rowKey,
}: {
  title: string;
  list: WordPressPreviewList<T>;
  explain: string;
  head: string[];
  row: (item: T) => ReactNode[];
  rowKey: (item: T) => string;
}) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-medium">
        {title} <Badge variant="secondary">{formatCount(list.total)}</Badge>
      </h3>
      <p className="text-sm text-muted-foreground">
        {explain}
        {list.total > list.items.length && (
          <> The first {formatCount(list.items.length)} are shown.</>
        )}
      </p>
      {list.items.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              {head.map((label) => (
                <TableHead key={label}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.items.map((item) => (
              <TableRow key={rowKey(item)}>
                {row(item).map((cell, index) => (
                  // oxlint-disable-next-line no-array-index-key -- fixed columns
                  <TableCell key={index} className="max-w-72 whitespace-normal">
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function Sku({ sku }: { sku: string }) {
  return sku ? (
    <span className="font-mono text-xs break-all">{sku}</span>
  ) : (
    <span className="text-muted-foreground">No SKU</span>
  );
}

function OurName({ name, active }: { name: string; active: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {name}
      {!active && <Badge variant="outline">Inactive</Badge>}
    </span>
  );
}

function WooName({ product }: { product: WordPressPreviewWooProduct }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {product.name || <span className="text-muted-foreground">No name</span>}
      {product.status !== 'publish' && (
        <Badge variant="outline">{product.status}</Badge>
      )}
      {product.type !== 'simple' && (
        <Badge variant="outline">{product.type}</Badge>
      )}
    </span>
  );
}

function Path({ category }: { category: WordPressPreviewCategory }) {
  return <span>{category.path.join(' › ')}</span>;
}
