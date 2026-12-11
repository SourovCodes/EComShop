import { createHash } from 'node:crypto';
import {
  CATEGORY_MAX,
  CATEGORY_NAME_MAX,
  CATEGORY_SLUG_MAX,
  type KontorCategoryPlan,
  type KontorCategoryPreview,
  type KontorRemovedCategory,
  slugify,
} from '@ecomshop/shared';
import type { KontorCategory } from './kontor.client.js';

/** A category here, as the plan needs it. */
export type LocalCategory = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  kontorCategoryId: string | null;
  productCount: number;
};

/** Where a category sits: a category here, a new one (by Kontor id), the top. */
type Place = string;
const TOP: Place = 'top';
const here = (id: string | null): Place => (id === null ? TOP : `id:${id}`);
const newOne = (kontorId: string): Place => `new:${kontorId}`;

/**
 * What syncing a shop's categories from Kontor would change, without
 * changing anything. Kontor is the source for the categories that came
 * from it (matched by Kontor id): new ones are added, names and parents
 * follow Kontor (slugs stay), and ones Kontor no longer has are deleted if
 * nothing is left in them, kept otherwise. Categories made here are left
 * alone. New categories get a slug free among their siblings.
 */
export function planKontorCategories(
  kontor: readonly KontorCategory[],
  local: readonly LocalCategory[],
): KontorCategoryPlan {
  const warnings: string[] = [];
  const blockers: string[] = [];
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

  const removed = removedCategories(local, kontorIds);
  if (nodes.size === 0 && removed.length > 0) {
    warnings.push(
      'Kontor sent no categories for this shop. Check its Kontor shop ID: nothing will be deleted while Kontor sends none.',
    );
    for (const category of removed) category.deletable = false;
  }

  // Where each Kontor category goes: under its Kontor parent's category
  // here, or under that parent once it is created.
  const placeOf = (node: Node): Place => {
    if (node.parentId === null) return TOP;
    const parent = byKontorId.get(node.parentId);
    return parent ? here(parent.id) : newOne(node.parentId);
  };

  // The slugs taken under each place after a sync, before new ones are
  // added: categories made here, removed ones that are kept, and Kontor's
  // existing ones where they go (each keeps its slug).
  const taken = new Map<Place, Map<string, string>>();
  const take = (place: Place, slug: string, name: string) => {
    const slugs = taken.get(place) ?? new Map<string, string>();
    taken.set(place, slugs);
    const other = slugs.get(slug);
    if (other === undefined) slugs.set(slug, name);
    return other;
  };
  const kept = new Set(
    removed.filter((c) => !c.deletable).map((c) => c.categoryId),
  );
  for (const category of local) {
    if (category.kontorCategoryId === null || kept.has(category.id)) {
      take(here(category.parentId), category.slug, category.name);
    }
  }

  const ordered = [...inTreeOrder(nodes)];
  for (const { node } of ordered) {
    const existing = byKontorId.get(node.id);
    if (!existing) continue;
    const other = take(placeOf(node), existing.slug, existing.name);
    if (other !== undefined) {
      blockers.push(
        `“${existing.name}” would move next to “${other}”, which has the same slug (${existing.slug}). Change one of the slugs, then sync.`,
      );
    }
  }

  const categories: KontorCategoryPreview[] = [];
  for (const { node, depth } of ordered) {
    const existing = byKontorId.get(node.id) ?? null;
    const place = placeOf(node);
    let slug: string;
    if (existing) {
      slug = existing.slug;
    } else {
      const wanted = slugify(node.name) || 'category';
      slug = wanted;
      for (let n = 2; take(place, slug, node.name) !== undefined; n++) {
        const suffix = `-${n}`;
        slug = `${wanted.slice(0, CATEGORY_SLUG_MAX - suffix.length).replace(/-+$/, '')}${suffix}`;
      }
      if (slug !== wanted) {
        warnings.push(
          `The slug “${wanted}” is taken next to “${node.name}”; it gets “${slug}”.`,
        );
      }
    }
    const moved = existing !== null && place !== here(existing.parentId);
    categories.push({
      kontorId: node.id,
      name: node.name,
      parentKontorId: node.parentId,
      depth,
      slug,
      categoryId: existing?.id ?? null,
      renamedFrom:
        existing && existing.name !== node.name ? existing.name : null,
      moved,
      movedFrom:
        moved && existing?.parentId
          ? (byId.get(existing.parentId)?.name ?? null)
          : null,
    });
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
  const after = local.length + counts.new - counts.deleted;
  if (after > CATEGORY_MAX) {
    blockers.push(
      `The shop would have ${after} categories; at most ${CATEGORY_MAX} are allowed.`,
    );
  }
  return { categories, removed, counts, warnings, blockers };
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
  // A loop (A under B under A) has no way to the top: break it at the
  // first of its categories in Kontor's list. A category under a loop
  // stays where it is; the loop is broken when its own turn comes.
  for (const node of nodes.values()) {
    const seen = new Set<string>([node.id]);
    let parent = node.parentId;
    while (parent !== null) {
      if (parent === node.id) {
        warnings.push(
          `Kontor’s categories around “${node.name}” are inside each other in a loop; “${node.name}” goes to the top level.`,
        );
        node.parentId = null;
        break;
      }
      // A loop above it, not through it.
      if (seen.has(parent)) break;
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

/**
 * What a plan would do, as a short hash: the preview sends it, and the sync
 * goes ahead only when its own plan has the same one.
 */
export function planFingerprint(plan: KontorCategoryPlan): string {
  const actions = {
    categories: plan.categories.map((c) => [
      c.kontorId,
      c.name,
      c.parentKontorId,
      c.categoryId,
      c.slug,
      c.moved,
      c.renamedFrom,
    ]),
    removed: plan.removed.map((c) => [c.categoryId, c.deletable]),
  };
  return createHash('sha256').update(JSON.stringify(actions)).digest('hex');
}
