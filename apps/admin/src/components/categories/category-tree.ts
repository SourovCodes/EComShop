// A shop's categories, as the API lists them (flat), arranged as a tree.
// Tested in category-tree.test.ts.
import type { Category } from '@ecomshop/shared';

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
