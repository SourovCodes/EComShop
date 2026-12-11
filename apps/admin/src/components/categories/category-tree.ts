// A shop's categories, as the API lists them (flat), arranged as a tree.
// Tested in category-tree.test.ts.
import type { Category } from '@ecomshop/shared';
import { formatQuantity } from '@/lib/format';

export type CategoryNode = Category & {
  children: CategoryNode[];
  /** 0 for the top level. */
  depth: number;
  /** The slugs from the top, e.g. "/mathe/geometrie". */
  path: string;
  /** The names from the top, e.g. "Mathe › Geometrie". */
  trail: string;
  /** Hidden from the shop because a category above it is inactive. */
  hiddenByParent: boolean;
};

/** Each level sorted by position; categories with a missing parent go last on top. */
export function buildTree(categories: readonly Category[]): CategoryNode[] {
  const byParent = new Map<string | null, Category[]>();
  const ids = new Set(categories.map((category) => category.id));
  for (const category of categories) {
    const parent =
      category.parentId && ids.has(category.parentId)
        ? category.parentId
        : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), category]);
  }
  const build = (
    parentId: string | null,
    depth: number,
    path: string,
    trail: string,
    hidden: boolean,
  ): CategoryNode[] =>
    (byParent.get(parentId) ?? [])
      .toSorted((a, b) => a.position - b.position)
      .map((category) => {
        const own = `${path}/${category.slug}`;
        const names = trail ? `${trail} › ${category.name}` : category.name;
        return {
          ...category,
          depth,
          path: own,
          trail: names,
          hiddenByParent: hidden,
          children: build(
            category.id,
            depth + 1,
            own,
            names,
            hidden || !category.active,
          ),
        };
      });
  return build(null, 0, '', '', false);
}

/** Every node, depth first, in the order the tree shows them. */
export function flatten(tree: readonly CategoryNode[]): CategoryNode[] {
  return tree.flatMap((node) => [node, ...flatten(node.children)]);
}

export function findNode(
  tree: readonly CategoryNode[],
  id: string,
): CategoryNode | undefined {
  return flatten(tree).find((node) => node.id === id);
}

/** The category and every one under it: where it can't be moved. */
export function selfAndBelow(node: CategoryNode): Set<string> {
  return new Set(flatten([node]).map((each) => each.id));
}

/** Where a category sits: its parent; its place is its order in a list. */
export type Placement = { id: string; parentId: string | null };

/** The tree's arrangement, depth first (as PUT …/categories/tree takes it). */
export function placementOf(tree: readonly CategoryNode[]): Placement[] {
  return flatten(tree).map(({ id, parentId }) => ({ id, parentId }));
}

/**
 * The categories as `placement` arranges them: its parents, and positions
 * by its order. Categories it doesn't list keep theirs, after the others.
 */
export function arrange(
  categories: readonly Category[],
  placement: readonly Placement[],
): Category[] {
  const next = new Map<string | null, number>();
  const placed = new Map<
    string,
    { parentId: string | null; position: number }
  >();
  for (const { id, parentId } of placement) {
    const position = next.get(parentId) ?? 0;
    next.set(parentId, position + 1);
    placed.set(id, { parentId, position });
  }
  return categories.map((category) => {
    const place = placed.get(category.id);
    return place
      ? { ...category, ...place }
      : { ...category, position: category.position + placement.length };
  });
}

/** A row of the sortable list: what the tree shows, flat. */
export type FlatItem = { id: string; parentId: string | null; depth: number };

/**
 * The rows shown, depth first: none under a collapsed category, nor under
 * the one being dragged (they move with it).
 */
export function visibleItems(
  tree: readonly CategoryNode[],
  hidden: ReadonlySet<string>,
): FlatItem[] {
  return tree.flatMap((node) => [
    { id: node.id, parentId: node.parentId, depth: node.depth },
    ...(hidden.has(node.id) ? [] : visibleItems(node.children, hidden)),
  ]);
}

/**
 * Where a dragged row would land: over `overId`, `offset` pixels to the
 * right (left when negative) of where it started, `indent` pixels a level.
 * The depth is kept between the row below's (it can't leave that row
 * without a parent) and one deeper than the row above's.
 */
export function projectDrop(
  items: readonly FlatItem[],
  activeId: string,
  overId: string,
  offset: number,
  indent: number,
): { depth: number; parentId: string | null } {
  const from = items.findIndex((item) => item.id === activeId);
  const to = items.findIndex((item) => item.id === overId);
  const active = items[from];
  const moved = moveItem(items, from, to);
  const above = moved[to - 1];
  const below = moved[to + 1];
  const max = above ? above.depth + 1 : 0;
  const min = below ? below.depth : 0;
  const depth = Math.min(
    max,
    Math.max(min, active.depth + Math.round(offset / indent)),
  );
  if (depth === 0 || !above) return { depth: 0, parentId: null };
  if (depth > above.depth) return { depth, parentId: above.id };
  if (depth === above.depth) return { depth, parentId: above.parentId };
  // Shallower than the row above: the parent of its ancestor at that depth.
  const ancestor = moved.slice(0, to).findLast((item) => item.depth === depth);
  return { depth, parentId: ancestor?.parentId ?? null };
}

/**
 * The placement after dropping `activeId` over `overId` with `parentId`:
 * what is under it moves along, and every parent stays before its children.
 */
export function moveCategory(
  categories: readonly Category[],
  placement: readonly Placement[],
  activeId: string,
  overId: string,
  parentId: string | null,
): Placement[] {
  const from = placement.findIndex((item) => item.id === activeId);
  const to = placement.findIndex((item) => item.id === overId);
  if (from < 0 || to < 0) return [...placement];
  const moved = moveItem(placement, from, to).map((item) =>
    item.id === activeId ? { ...item, parentId } : item,
  );
  return placementOf(buildTree(arrange(categories, moved)));
}

function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const copy = [...items];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

export type CategorySearch = { shop?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ?shop=<id>; anything else is left out (the first shop is shown). */
export function parseCategorySearch(
  search: Record<string, unknown>,
): CategorySearch {
  return typeof search.shop === 'string' && UUID.test(search.shop)
    ? { shop: search.shop }
    : {};
}

const LAST_SHOP_KEY = 'ecomshop.categories.shop';

/**
 * The shop last shown on the categories page, kept in localStorage so the
 * page opens on it again (also after the browser restarts). Undefined when
 * none is kept, the value isn't a shop id or storage can't be read.
 */
export function lastCategoryShop(storage = safeStorage()): string | undefined {
  try {
    const id = storage?.getItem(LAST_SHOP_KEY);
    return id && UUID.test(id) ? id : undefined;
  } catch {
    return undefined; // blocked storage: the first shop shows
  }
}

/**
 * Keeps the shop shown; undefined forgets it (it no longer exists, or an
 * admin signed in or out: nothing carries over between admins).
 */
export function rememberCategoryShop(
  id: string | undefined,
  storage = safeStorage(),
): void {
  try {
    if (id) storage?.setItem(LAST_SHOP_KEY, id);
    else storage?.removeItem(LAST_SHOP_KEY);
  } catch {
    // Full or blocked storage: the page just opens on the first shop.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * What else a delete does: the categories under it go too, and products
 * stay, only taken out of them.
 */
export function deleteEffects(
  tree: readonly CategoryNode[],
  category: CategoryNode,
): string[] {
  const node = findNode(tree, category.id);
  const branch = node ? flatten([node]) : [];
  const below = branch.length - 1;
  const products = branch.some((each) => each.productCount > 0);
  const lines: string[] = [];
  if (below > 0) {
    lines.push(
      `${formatQuantity(below, 'subcategory', 'subcategories')} under it ${below === 1 ? 'is' : 'are'} deleted too.`,
    );
  }
  if (products) {
    lines.push(
      below > 0
        ? 'Their products stay, only taken out of these categories.'
        : `Its ${formatQuantity(category.productCount, 'product')} ${category.productCount === 1 ? 'stays' : 'stay'}, only taken out of it.`,
    );
  }
  return lines;
}
