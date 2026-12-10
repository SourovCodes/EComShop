import {
  CATEGORY_NAME_MAX,
  type KontorCategoryPlan,
  type KontorCategoryPreview,
  type KontorRemovedCategory,
} from '@ecomshop/shared';
import type { KontorCategory } from './kontor.client.js';

/** A category here, as the plan needs it. */
export type LocalCategory = {
  id: string;
  parentId: string | null;
  name: string;
  kontorCategoryId: string | null;
  productCount: number;
};

/**
 * What syncing a shop's categories from Kontor would change, without
 * changing anything. Kontor is the source for the categories that came
 * from it (matched by Kontor id): new ones are added, names and parents
 * follow Kontor, and ones Kontor no longer has are deleted if nothing is
 * left in them, kept otherwise. Categories made here are left alone.
 */
export function planKontorCategories(
  kontor: readonly KontorCategory[],
  local: readonly LocalCategory[],
): KontorCategoryPlan {
  const warnings: string[] = [];
  const nodes = cleanTree(kontor, warnings);
  const kontorIds = new Set(nodes.keys());

  const byKontorId = new Map<string, LocalCategory>();
  const byId = new Map<string, LocalCategory>();
  for (const category of local) {
    byId.set(category.id, category);
    if (category.kontorCategoryId !== null) {
      byKontorId.set(category.kontorCategoryId, category);
    }
  }

  const categories: KontorCategoryPreview[] = [];
  for (const { node, depth } of inTreeOrder(nodes)) {
    const here = byKontorId.get(node.id) ?? null;
    let moved = false;
    if (here) {
      // Where it belongs: the top, or under its Kontor parent's category
      // here (a new one, if that parent is new too).
      const target =
        node.parentId === null
          ? null
          : (byKontorId.get(node.parentId)?.id ?? 'new');
      moved = target !== here.parentId;
    }
    categories.push({
      kontorId: node.id,
      name: node.name,
      parentKontorId: node.parentId,
      depth,
      categoryId: here?.id ?? null,
      renamedFrom: here && here.name !== node.name ? here.name : null,
      moved,
      movedFrom:
        moved && here?.parentId
          ? (byId.get(here.parentId)?.name ?? null)
          : null,
    });
  }

  const removed = removedCategories(local, kontorIds);
  if (nodes.size === 0 && removed.length > 0) {
    warnings.push(
      'Kontor sent no categories for this shop. Check its Kontor shop ID: nothing will be deleted while Kontor sends none.',
    );
    for (const category of removed) category.deletable = false;
  }

  const counts = {
    new: categories.filter((c) => c.categoryId === null).length,
    renamed: categories.filter((c) => c.renamedFrom !== null).length,
    moved: categories.filter((c) => c.moved).length,
    deleted: removed.filter((c) => c.deletable).length,
    kept: removed.filter((c) => !c.deletable).length,
    unchanged: categories.filter(
      (c) => c.categoryId !== null && c.renamedFrom === null && !c.moved,
    ).length,
  };
  return { categories, removed, counts, warnings };
}

type Node = KontorCategory;

/**
 * Kontor's list as a tree the sync can follow: each id once, names that
 * fit, and every parent present and above its child (or the category goes
 * to the top level). Each fix is said in `warnings`.
 */
function cleanTree(
  kontor: readonly KontorCategory[],
  warnings: string[],
): Map<string, Node> {
  const nodes = new Map<string, Node>();
  for (const category of kontor) {
    if (nodes.has(category.id)) {
      warnings.push(
        `Kontor sent the category id “${category.id}” twice; the first is used.`,
      );
      continue;
    }
    let name = category.name;
    if (!name) {
      warnings.push(
        `Kontor’s category “${category.id}” has no name; its id is used.`,
      );
      name = category.id;
    }
    if (name.length > CATEGORY_NAME_MAX) {
      warnings.push(
        `“${name.slice(0, 40)}…” is longer than ${CATEGORY_NAME_MAX} characters and is cut.`,
      );
      name = name.slice(0, CATEGORY_NAME_MAX).trim();
    }
    nodes.set(category.id, { ...category, name });
  }
  for (const node of nodes.values()) {
    if (node.parentId === null) continue;
    if (node.parentId === node.id || !nodes.has(node.parentId)) {
      warnings.push(
        `Kontor’s category “${node.name}” has a parent Kontor didn’t send; it goes to the top level.`,
      );
      node.parentId = null;
    }
  }
  // A loop (A under B under A) has no way to the top: break it.
  for (const node of nodes.values()) {
    const seen = new Set<string>([node.id]);
    let parent = node.parentId;
    while (parent !== null) {
      if (seen.has(parent)) {
        warnings.push(
          `Kontor’s categories around “${node.name}” are inside each other in a loop; “${node.name}” goes to the top level.`,
        );
        node.parentId = null;
        break;
      }
      seen.add(parent);
      parent = nodes.get(parent)?.parentId ?? null;
    }
  }
  return nodes;
}

/** Depth first: each category, then the ones under it, in Kontor's order. */
function* inTreeOrder(
  nodes: Map<string, Node>,
): Generator<{ node: Node; depth: number }> {
  const children = new Map<string | null, Node[]>();
  for (const node of nodes.values()) {
    const list = children.get(node.parentId) ?? [];
    list.push(node);
    children.set(node.parentId, list);
  }
  function* visit(
    parentId: string | null,
    depth: number,
  ): Generator<{ node: Node; depth: number }> {
    for (const node of children.get(parentId) ?? []) {
      yield { node, depth };
      yield* visit(node.id, depth + 1);
    }
  }
  yield* visit(null, 0);
}

/**
 * Categories here with a Kontor id Kontor no longer has. One is deleted
 * only if nothing would be left in it: no products, and every category
 * under it either moves away (Kontor still has it) or is deleted too.
 */
function removedCategories(
  local: readonly LocalCategory[],
  kontorIds: Set<string>,
): KontorRemovedCategory[] {
  const gone = local.filter(
    (c) => c.kontorCategoryId !== null && !kontorIds.has(c.kontorCategoryId),
  );
  const goneIds = new Set(gone.map((c) => c.id));
  const children = new Map<string, LocalCategory[]>();
  for (const category of local) {
    if (category.parentId === null) continue;
    const list = children.get(category.parentId) ?? [];
    list.push(category);
    children.set(category.parentId, list);
  }
  const memo = new Map<string, boolean>();
  const deletable = (category: LocalCategory): boolean => {
    const known = memo.get(category.id);
    if (known !== undefined) return known;
    const result =
      category.productCount === 0 &&
      (children.get(category.id) ?? []).every((child) =>
        child.kontorCategoryId !== null && kontorIds.has(child.kontorCategoryId)
          ? true
          : goneIds.has(child.id) && deletable(child),
      );
    memo.set(category.id, result);
    return result;
  };
  return gone.map((category) => ({
    categoryId: category.id,
    name: category.name,
    kontorId: category.kontorCategoryId as string,
    deletable: deletable(category),
  }));
}
