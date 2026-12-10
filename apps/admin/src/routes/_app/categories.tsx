import type { Shop } from '@ecomshop/shared';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { FolderTreeIcon, PlusIcon } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CategoryForm } from '@/components/categories/category-form';
import {
  type CategoryNode,
  buildTree,
  findNode,
  parseCategorySearch,
} from '@/components/categories/category-tree';
import { CategoryTreeView } from '@/components/categories/category-tree-view';
import { errorMessage } from '@/components/forms/save-error';
import { useLeaveGuard } from '@/components/forms/use-leave-guard';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  categoriesQuery,
  reorderCategories,
  shopChoicesQuery,
} from '@/lib/categories';
import { formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/categories')({
  // The shop shown: ?shop=<id>, else the first by name.
  validateSearch: parseCategorySearch,
  loaderDeps: ({ search }) => ({ shop: search.shop }),
  loader: async ({ deps }) => {
    const shops = await queryClient.ensureQueryData(shopChoicesQuery());
    const shop = pickShop(shops.items, deps.shop);
    if (shop) await queryClient.ensureQueryData(categoriesQuery(shop.id));
  },
  staticData: { crumb: 'Categories' },
  component: CategoriesPage,
});

function pickShop(shops: Shop[], id: string | undefined) {
  return shops.find((shop) => shop.id === id) ?? shops[0];
}

function CategoriesPage() {
  const search = Route.useSearch();
  const { data: shops } = useSuspenseQuery(shopChoicesQuery());
  const shop = pickShop(shops.items, search.shop);

  if (!shop) {
    return (
      <PageHeader
        title="Categories"
        description={
          <>
            Each shop has its own categories.{' '}
            <Link to="/shops/new" className="underline">
              Create a shop
            </Link>{' '}
            first.
          </>
        }
      />
    );
  }
  return (
    <ShopCategories
      key={shop.id}
      shop={shop}
      shops={shops.items}
      moreShops={shops.total > shops.items.length}
    />
  );
}

type Panel =
  { kind: 'new'; parentId: string | null } | { kind: 'edit'; id: string };

function ShopCategories({
  shop,
  shops,
  moreShops,
}: {
  shop: Shop;
  shops: Shop[];
  moreShops: boolean;
}) {
  const navigate = Route.useNavigate();
  const { data: list } = useSuspenseQuery(categoriesQuery(shop.id));
  const tree = useMemo(() => buildTree(list), [list]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [reordering, setReordering] = useState(false);
  // The open form's unsaved changes, for closing the panel or leaving.
  const dirty = useRef(false);
  useLeaveGuard(() => dirty.current);

  const editing = panel?.kind === 'edit' ? findNode(tree, panel.id) : undefined;
  const open =
    panel !== null && (panel.kind === 'new' || editing !== undefined);
  const newParent =
    panel?.kind === 'new' && panel.parentId
      ? findNode(tree, panel.parentId)
      : undefined;

  function close() {
    if (
      dirty.current &&
      !window.confirm('You have unsaved changes. Close without saving?')
    ) {
      return;
    }
    dirty.current = false;
    setPanel(null);
  }

  function reorder(parentId: string | null, ids: string[]) {
    setReordering(true);
    reorderCategories(shop.id, parentId, ids)
      .catch((error: unknown) =>
        toast.error(
          `Could not change the order, so it is as before. ${errorMessage(error)}`,
        ),
      )
      .finally(() => setReordering(false));
  }

  const shopItems = shops.map((each) => ({
    value: each.id,
    label: `${each.name} (${SHOP_TYPE_LABELS[each.type]})`,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description={`${formatQuantity(list.length, 'category', 'categories')} in ${shop.name}. Drag a handle to change the order; open a category to rename, move or delete it.`}
        actions={
          <Button onClick={() => setPanel({ kind: 'new', parentId: null })}>
            <PlusIcon />
            New category
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={shopItems}
          value={shop.id}
          onValueChange={(value) => {
            if (value) void navigate({ search: { shop: String(value) } });
          }}
        >
          <SelectTrigger aria-label="Shop" className="min-w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {shopItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {moreShops && (
          <span className="text-sm text-muted-foreground">
            The first {shops.length} shops by name.
          </span>
        )}
      </div>

      {tree.length === 0 ? (
        <button
          type="button"
          onClick={() => setPanel({ kind: 'new', parentId: null })}
          className="flex h-32 w-full max-w-3xl flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-sm text-muted-foreground hover:bg-muted/50"
        >
          <FolderTreeIcon className="size-5" />
          No categories in {shop.name} yet. Create the first one.
        </button>
      ) : (
        <div className="max-w-3xl">
          <CategoryTreeView
            tree={tree}
            canReorder={!reordering}
            onReorder={reorder}
            onEdit={(node: CategoryNode) =>
              setPanel({ kind: 'edit', id: node.id })
            }
            onAddUnder={(node: CategoryNode) =>
              setPanel({ kind: 'new', parentId: node.id })
            }
          />
        </div>
      )}

      <Sheet
        open={open}
        onOpenChange={(isOpen) => {
          if (!isOpen) close();
        }}
      >
        <SheetContent className="overflow-y-auto">
          {panel && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {editing ? editing.name : 'New category'}
                </SheetTitle>
                <SheetDescription>
                  {editing
                    ? `In ${shop.name}`
                    : newParent
                      ? `Under ${newParent.name}, in ${shop.name}`
                      : `On the top level of ${shop.name}`}
                </SheetDescription>
              </SheetHeader>
              <CategoryForm
                key={panel.kind === 'edit' ? panel.id : `new-${panel.parentId}`}
                shopId={shop.id}
                tree={tree}
                category={editing}
                parentId={panel.kind === 'new' ? panel.parentId : null}
                onDirtyChange={(value) => {
                  dirty.current = value;
                }}
                onCancel={close}
                onDone={() => {
                  dirty.current = false;
                  setPanel(null);
                }}
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
