import type { ProductPage, ShopType } from '@ecomshop/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ImageIcon, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { categoryProductsQuery, setInCategory } from '@/lib/categories';
import { formatQuantity } from '@/lib/format';
import { useDebouncedValue } from '@/lib/use-debounced-value';

/**
 * The products in one category, by title: add by searching name or SKU,
 * remove with ×. Each change saves at once.
 */
export function CategoryProducts({
  shopId,
  shopType,
  categoryId,
  categoryName,
}: {
  shopId: string;
  shopType: ShopType;
  categoryId: string;
  categoryName: string;
}) {
  const list = useInfiniteQuery(categoryProductsQuery(shopId, categoryId));
  // Unique by id: offset pages can overlap when products change in between.
  const items = [
    ...new Map(
      (list.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [
        item.id,
        item,
      ]),
    ).values(),
  ];
  const total = list.data?.pages[0]?.total ?? 0;
  // Products with a change under way (several may run at once).
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const change = async (productId: string, name: string, inIt: boolean) => {
    setBusy((now) => new Set(now).add(productId));
    try {
      await setInCategory(shopId, categoryId, productId, inIt);
      toast.success(
        inIt ? `Added ${name} to ${categoryName}` : `Removed ${name}`,
        inIt
          ? undefined
          : {
              action: {
                label: 'Undo',
                onClick: () => void change(productId, name, true),
              },
            },
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save');
    } finally {
      setBusy((now) => {
        const next = new Set(now);
        next.delete(productId);
        return next;
      });
    }
  };

  return (
    <section className="space-y-3 border-t px-4 pt-4 pb-6">
      <div>
        <h3 className="text-sm font-medium">Products</h3>
        <p className="text-sm text-muted-foreground">
          {list.isPending
            ? 'Loading…'
            : total === 0
              ? 'None yet. Changes here save at once.'
              : `${formatQuantity(total, 'product', 'products')} directly in it, by title. Changes here save at once.`}
        </p>
      </div>

      <AddProduct
        shopType={shopType}
        busy={busy}
        added={new Set(items.map((item) => item.id))}
        onAdd={(id, name) => void change(id, name, true)}
      />

      {list.isError && (
        <p className="text-sm text-destructive">
          The products could not be loaded.{' '}
          <button
            type="button"
            className="underline"
            onClick={() => void list.refetch()}
          >
            Retry
          </button>
        </p>
      )}

      <ul className="divide-y rounded-lg border empty:hidden">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-3 py-2">
            <Thumb url={item.thumbnailUrl} />
            <div className="min-w-0 flex-1">
              <Link
                to="/products/$productId"
                params={{ productId: item.id }}
                className="block truncate text-sm hover:underline"
                title={item.name}
              >
                {item.name}
              </Link>
              <span className="font-mono text-xs text-muted-foreground">
                {item.sku}
              </span>
            </div>
            {!item.active && <Badge variant="outline">Inactive</Badge>}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${item.name} from this category`}
              disabled={busy.has(item.id)}
              onClick={() => void change(item.id, item.name, false)}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>

      {list.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? 'Loading…' : 'Show more'}
        </Button>
      )}
    </section>
  );
}

function AddProduct({
  shopType,
  busy,
  added,
  onAdd,
}: {
  shopType: ShopType;
  busy: ReadonlySet<string>;
  /** Products shown in the list below (pages not loaded aren't known). */
  added: Set<string>;
  onAdd: (id: string, name: string) => void;
}) {
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), 250);
  const results = useQuery({
    queryKey: ['products', 'list', 'pick', q],
    queryFn: () =>
      api<ProductPage>(
        `/products?${new URLSearchParams({ q, limit: '8', sort: 'name' })}`,
      ),
    enabled: q.length > 0,
  });

  return (
    <div className="space-y-2">
      <Input
        type="search"
        placeholder="Add a product: search by title or SKU"
        aria-label="Search products to add"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {q && (
        <ul className="divide-y rounded-lg border bg-muted/30">
          {results.isPending && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              Searching…
            </li>
          )}
          {results.isError && (
            <li className="px-3 py-2 text-sm text-destructive">
              The search failed.
            </li>
          )}
          {results.data?.items.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              No product matches.
            </li>
          )}
          {results.data?.items.map((item) => {
            const name = titleFor(item.name, shopType);
            return (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                <Thumb url={item.thumbnailUrl} />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm" title={name}>
                    {name}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {item.sku}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy.has(item.id) || added.has(item.id)}
                  onClick={() => onAdd(item.id, name)}
                >
                  {added.has(item.id) ? (
                    'Added'
                  ) : (
                    <>
                      <Plus />
                      Add
                    </>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The shop type's own title, else the first filled (B2C, B2B, Edu). */
function titleFor(name: Record<ShopType, string>, type: ShopType) {
  return name[type] || name.b2c || name.b2b || name.edu;
}

function Thumb({ url }: { url: string | null }) {
  return url ? (
    <img
      src={url}
      alt=""
      className="size-8 shrink-0 rounded object-cover"
      loading="lazy"
    />
  ) : (
    <span className="flex size-8 shrink-0 items-center justify-center rounded border border-dashed text-muted-foreground">
      <ImageIcon className="size-4" />
    </span>
  );
}
