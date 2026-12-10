import type { Shop } from '@ecomshop/shared';
import { useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Fragment } from 'react';
import {
  type CategoryNode,
  buildTree,
  flatten,
} from '@/components/categories/category-tree';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { categoriesQuery, shopChoicesQuery } from '@/lib/categories';
import { formatQuantity } from '@/lib/format';
import { SHOP_TYPE_LABELS } from '@/lib/labels';

/**
 * The categories to save: `current` (the server's now) with this form's
 * changes, what `edited` adds to or takes from `loaded`, applied.
 */
export function mergeCategoryIds(
  loaded: string[],
  edited: string[],
  current: string[],
): string[] {
  const removed = new Set(loaded.filter((id) => !edited.includes(id)));
  const added = edited.filter((id) => !loaded.includes(id));
  return [...new Set([...current.filter((id) => !removed.has(id)), ...added])];
}

/**
 * The product's categories: one picker per shop, from that shop's tree.
 * `value` holds ids from every shop; saved with the form.
 */
export function ProductCategories({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data: shops } = useSuspenseQuery(shopChoicesQuery());
  const lists = useSuspenseQueries({
    queries: shops.items.map((shop) => categoriesQuery(shop.id)),
  });
  const trees = lists.map((list) => flatten(buildTree(list.data)));
  // Ids in no tree shown here (a shop past the first 100): kept as they are.
  const shown = new Set(trees.flat().map((node) => node.id));
  const elsewhere = value.filter((id) => !shown.has(id)).length;

  if (shops.items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No shops yet, so no categories.{' '}
        <Link to="/shops/new" className="underline">
          Create a shop
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {shops.items.map((shop, index) => (
        <ShopPicker
          key={shop.id}
          shop={shop}
          nodes={trees[index]}
          value={value}
          onChange={onChange}
        />
      ))}
      {elsewhere > 0 && (
        <p className="text-sm text-muted-foreground">
          Also in {formatQuantity(elsewhere, 'category', 'categories')} of shops
          not listed here; they stay as they are.
        </p>
      )}
    </div>
  );
}

function ShopPicker({
  shop,
  nodes,
  value,
  onChange,
}: {
  shop: Shop;
  nodes: CategoryNode[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const anchor = useComboboxAnchor();
  const id = `categories-${shop.id}`;
  const mine = new Set(nodes.map((node) => node.id));
  const selected = nodes.filter((node) => value.includes(node.id));

  return (
    <Field>
      <FieldLabel htmlFor={id}>
        {shop.name}
        <span className="font-normal text-muted-foreground">
          ({SHOP_TYPE_LABELS[shop.type]})
        </span>
      </FieldLabel>
      {nodes.length === 0 ? (
        <FieldDescription>
          This shop has no categories yet.{' '}
          <Link
            to="/categories"
            search={{ shop: shop.id }}
            className="underline"
          >
            Add some
          </Link>
          .
        </FieldDescription>
      ) : (
        <Combobox
          multiple
          autoHighlight
          items={nodes}
          value={selected}
          // Searching matches the whole trail, e.g. "mathe geo".
          itemToStringLabel={(node: CategoryNode) => node.trail}
          isItemEqualToValue={(a: CategoryNode, b: CategoryNode) =>
            a.id === b.id
          }
          onValueChange={(next: CategoryNode[]) =>
            onChange([
              // Other shops' categories stay, this shop's are replaced.
              ...value.filter((each) => !mine.has(each)),
              ...next.map((node) => node.id),
            ])
          }
        >
          <ComboboxChips ref={anchor}>
            <ComboboxValue>
              {(chosen: CategoryNode[]) => (
                <Fragment>
                  {chosen.map((node) => (
                    <ComboboxChip key={node.id} title={node.trail}>
                      {node.trail}
                    </ComboboxChip>
                  ))}
                  <ComboboxChipsInput
                    id={id}
                    // Enter picks the highlighted category; with none (no
                    // match) it would submit the product form.
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                    placeholder={chosen.length ? '' : 'Add a category…'}
                  />
                </Fragment>
              )}
            </ComboboxValue>
          </ComboboxChips>
          <ComboboxContent anchor={anchor}>
            <ComboboxEmpty>No category matches.</ComboboxEmpty>
            <ComboboxList>
              {(node: CategoryNode) => (
                <ComboboxItem key={node.id} value={node}>
                  <span
                    className="truncate"
                    style={{ paddingLeft: `${node.depth * 0.75}rem` }}
                  >
                    {node.name}
                    {node.depth > 0 && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {node.trail.slice(0, -node.name.length - 3)}
                      </span>
                    )}
                  </span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
    </Field>
  );
}
