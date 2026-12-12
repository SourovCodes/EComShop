import type { Shop } from '@ecomshop/shared';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, redirect } from '@tanstack/react-router';
import {
  CloudDownloadIcon,
  CloudUploadIcon,
  FolderTreeIcon,
  PlusIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CategoryForm } from '@/components/categories/category-form';
import { CategoryProducts } from '@/components/categories/category-products';
import { CategoryTranslations } from '@/components/categories/category-translations';
import {
  type CategoryNode,
  type Placement,
  arrange,
  buildTree,
  findNode,
  lastCategoryShop,
  moveCategory,
  parseCategorySearch,
  placementOf,
  rememberCategoryShop,
} from '@/components/categories/category-tree';
import { CategoryTreeView } from '@/components/categories/category-tree-view';
import { KontorPreview } from '@/components/categories/kontor-preview';
import { KontorSendPreview } from '@/components/categories/kontor-send-preview';
import { KontorShopName } from '@/components/shops/kontor-shop-name';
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
import { ApiError } from '@/lib/api';
import { loadOrNotFound, shopQuery } from '@/lib/catalog';
import {
  categoriesQuery,
  saveCategoryTree,
  shopChoicesQuery,
} from '@/lib/categories';
import { formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';
import { queryClient } from '@/lib/query-client';

export const Route = createFileRoute('/_app/categories')({
  // The shop shown: ?shop=<id>, else the last one shown (localStorage), else
  // the first by name.
  validateSearch: parseCategorySearch,
  loaderDeps: ({ search }) => ({ shop: search.shop }),
  loader: async ({ deps }) => {
    const shops = await queryClient.ensureQueryData(shopChoicesQuery());
    const last = deps.shop ? undefined : lastCategoryShop();
    if (last) {
      // 'gone' only on a 404; other failures (API down, session expired)
      // keep it for next time and show the first shop now.
      const found = shops.items.some((each) => each.id === last)
        ? 'found'
        : await queryClient.ensureQueryData(shopQuery(last)).then(
            () => 'found' as const,
            (error: unknown) =>
              error instanceof ApiError && error.status === 404
                ? ('gone' as const)
                : ('unknown' as const),
          );
      if (found === 'found') {
        throw redirect({
          to: '/categories',
          search: { shop: last },
          replace: true,
        });
      }
      if (found === 'gone') rememberCategoryShop(undefined);
    }
    let shop = deps.shop
      ? shops.items.find((each) => each.id === deps.shop)
      : shops.items[0];
    // A shop past the picker's first 100: read on its own (404: not found).
    if (deps.shop && !shop) {
      const id = deps.shop;
      shop = await loadOrNotFound(() =>
        queryClient.ensureQueryData(shopQuery(id)),
      );
    }
    if (shop) await queryClient.ensureQueryData(categoriesQuery(shop.id));
  },
  notFoundComponent: () => (
    <PageHeader
      title="Shop not found"
      description={
        <Link to="/categories" className="underline">
          Back to categories
        </Link>
      }
    />
  ),
  staticData: { crumb: 'Categories' },
  component: CategoriesPage,
});

function CategoriesPage() {
  const search = Route.useSearch();
  const { data: shops } = useSuspenseQuery(shopChoicesQuery());
  const listed = search.shop
    ? shops.items.find((each) => each.id === search.shop)
    : shops.items[0];
  // Loaded by the loader when the URL names a shop the picker doesn't list.
  const { data: other } = useQuery({
    ...shopQuery(search.shop ?? ''),
    enabled: search.shop !== undefined && listed === undefined,
  });
  const shop = listed ?? other;
  const shownId = shop?.id;
  useEffect(() => {
    if (shownId) rememberCategoryShop(shownId);
  }, [shownId]);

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
      shops={listed ? shops.items : [...shops.items, shop]}
      moreShops={shops.total > shops.items.length}
    />
  );
}

type Panel =
  | { kind: 'new'; parentId: string | null }
  | { kind: 'edit'; id: string; node: CategoryNode };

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
  // Moves made by dragging, shown at once and saved with Save (null: none).
  const [draft, setDraft] = useState<Placement[] | null>(null);
  const saved = useMemo(() => placementOf(buildTree(list)), [list]);
  const tree = useMemo(
    () => buildTree(draft ? arrange(list, draft) : list),
    [list, draft],
  );
  const [panel, setPanel] = useState<Panel | null>(null);
  const [kontorOpen, setKontorOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  // A Kontor sync or send is running: the tree is locked until it ends.
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // The open form's unsaved changes, for closing the panel or leaving.
  const dirty = useRef(false);
  // Its translated names, saved apart from the form.
  const namesDirty = useRef(false);
  const setNamesDirty = useCallback((value: boolean) => {
    namesDirty.current = value;
  }, []);
  const moved = useRef(false);
  useEffect(() => {
    moved.current = draft !== null;
  }, [draft]);
  useLeaveGuard(() => dirty.current || namesDirty.current || moved.current);

  const found = panel?.kind === 'edit' ? findNode(tree, panel.id) : undefined;
  // If it goes from the tree, the panel keeps showing it as it was opened.
  const editing = panel?.kind === 'edit' ? (found ?? panel.node) : undefined;
  const gone = panel?.kind === 'edit' && found === undefined;
  const open = panel !== null;
  // Unsaved changes to a category that no longer exists can't be saved.
  useEffect(() => {
    if (gone) dirty.current = false;
  }, [gone]);
  const newParent =
    panel?.kind === 'new' && panel.parentId
      ? findNode(tree, panel.parentId)
      : undefined;

  function close() {
    if (
      (dirty.current || namesDirty.current) &&
      !window.confirm('You have unsaved changes. Close without saving?')
    ) {
      return;
    }
    dirty.current = false;
    namesDirty.current = false;
    setPanel(null);
  }

  function move(activeId: string, overId: string, parentId: string | null) {
    const next = moveCategory(list, draft ?? saved, activeId, overId, parentId);
    const same =
      next.length === saved.length &&
      next.every(
        (item, index) =>
          item.id === saved[index].id &&
          item.parentId === saved[index].parentId,
      );
    setDraft(same ? null : next);
    setSaveError(null);
  }

  function save() {
    if (!draft) return;
    setSaving(true);
    setSaveError(null);
    saveCategoryTree(shop.id, draft)
      .then(() => {
        setDraft(null);
        toast.success('Category tree saved');
      })
      .catch((error: unknown) => setSaveError(errorMessage(error)))
      .finally(() => setSaving(false));
  }

  const shopItems = shops.map((each) => ({
    value: each.id,
    label: `${each.name} (${SHOP_TYPE_LABELS[each.type]})`,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description={`${formatQuantity(list.length, 'category', 'categories')} in ${shop.name}. Drag a handle up or down to change the order, right or left to change the level, then save; open a category to rename or delete it.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {shop.kontorShopId && (
              <>
                {/* Beside the button, so its name stays "Fetch from Kontor". */}
                <span className="text-sm text-muted-foreground">
                  Kontor shop:{' '}
                  <span className="text-foreground">
                    <KontorShopName id={shop.kontorShopId} />
                  </span>
                </span>
                <Button variant="outline" onClick={() => setKontorOpen(true)}>
                  <CloudDownloadIcon />
                  Fetch from Kontor
                </Button>
                <Button variant="outline" onClick={() => setSendOpen(true)}>
                  <CloudUploadIcon />
                  Send to Kontor
                </Button>
              </>
            )}
            <Button
              disabled={draft !== null || syncing}
              onClick={() => setPanel({ kind: 'new', parentId: null })}
            >
              <PlusIcon />
              New category
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={shopItems}
          value={shop.id}
          disabled={draft !== null || syncing}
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
            canMove={!saving && !syncing}
            canEdit={draft === null && !syncing}
            onMove={move}
            onEdit={(node: CategoryNode) =>
              setPanel({ kind: 'edit', id: node.id, node })
            }
            onAddUnder={(node: CategoryNode) =>
              setPanel({ kind: 'new', parentId: node.id })
            }
          />
          {draft && (
            <div className="sticky bottom-0 z-10 mt-3 space-y-2 border-t bg-background/95 py-3 backdrop-blur supports-backdrop-filter:bg-background/80">
              {saveError && (
                <p role="alert" className="text-sm text-destructive">
                  {saveError}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={save} disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => {
                    setDraft(null);
                    setSaveError(null);
                  }}
                >
                  Discard
                </Button>
                <span className="text-sm text-muted-foreground">
                  The tree has unsaved changes. Save or discard them to edit
                  categories or pick another shop.
                </span>
              </div>
            </div>
          )}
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
                gone={gone}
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
              {editing && !gone && (
                <CategoryTranslations
                  key={`names-${editing.id}`}
                  shopId={shop.id}
                  categoryId={editing.id}
                  onDirtyChange={setNamesDirty}
                />
              )}
              {editing && !gone && (
                <CategoryProducts
                  key={`products-${editing.id}`}
                  shopId={shop.id}
                  shopType={shop.type}
                  categoryId={editing.id}
                  categoryName={editing.name}
                />
              )}
            </>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={kontorOpen} onOpenChange={setKontorOpen}>
        <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Categories in Kontor</SheetTitle>
            <SheetDescription>
              What syncing {shop.name} from Kontor would change. Nothing changes
              until you press Sync.
            </SheetDescription>
          </SheetHeader>
          {kontorOpen && (
            <KontorPreview
              shopId={shop.id}
              shopName={shop.name}
              locked={draft !== null}
              onSyncingChange={setSyncing}
            />
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={sendOpen} onOpenChange={setSendOpen}>
        <SheetContent className="overflow-y-auto data-[side=right]:sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Send to Kontor</SheetTitle>
            <SheetDescription>
              What sending {shop.name}’s categories would change in Kontor:
              Kontor’s tree for this shop becomes exactly this one. Nothing
              changes until you press Send.
            </SheetDescription>
          </SheetHeader>
          {sendOpen && (
            <KontorSendPreview
              shopId={shop.id}
              shopName={shop.name}
              locked={draft !== null}
              onSendingChange={setSyncing}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
