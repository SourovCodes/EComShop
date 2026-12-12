import { createHash } from 'node:crypto';
import type {
  WordPressCategoryAction,
  WordPressCategorySendItem,
  WordPressPreviewCategory,
  WordPressPreviewList,
} from '@ecomshop/shared';
import type { WooCategory } from './woocommerce.client.js';
import { BY_TEXT, listed, nameKey, walk } from './wordpress-takeover-plan.js';

/** A category of the shop here, as sending needs it. */
export type SendCategory = {
  id: string;
  parentId: string | null;
  position: number;
  name: string;
  slug: string;
  active: boolean;
  /** Its picture (our file's key and public address); null: none. */
  image: { key: string; url: string } | null;
};

/** A link saved by an earlier send (`category_id` null: deleted here). */
export type CategoryLink = {
  wooId: number;
  categoryId: string | null;
  /** The picture last sent with it (our file's key). */
  imageKey?: string | null;
};

/** A picture to send: our file's key (saved once sent) and address. */
export type PlannedPicture = { key: string; url: string };

export type CategorySendInput = {
  categories: SendCategory[];
  wooCategories: WooCategory[];
  links: CategoryLink[];
};

/** One of ours to create, parents first (`parentId` ours, null at the top). */
export type PlannedCreate = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  position: number;
  path: string[];
  image: PlannedPicture | null;
};

/** One to change in WooCommerce (sent in tree order, parents first). */
export type PlannedUpdate = {
  id: string;
  wooId: number;
  parentId: string | null;
  name: string;
  position: number;
  path: string[];
  /** Sent only when new or changed (none here: WooCommerce keeps its own). */
  image: PlannedPicture | null;
};

export type CategorySendPlan = {
  items: WordPressCategorySendItem[];
  creates: PlannedCreate[];
  updates: PlannedUpdate[];
  /** Found by their names: links to save. */
  links: Array<{ id: string; wooId: number }>;
  /** To delete in WooCommerce (and forget the link). */
  deletes: Array<{ wooId: number; path: string[] }>;
  /** Links to WooCommerce categories that are gone there: forgotten. */
  staleLinks: number[];
  counts: Record<WordPressCategoryAction, number> & { leftAlone: number };
  leftAlone: WordPressPreviewList<WordPressPreviewCategory>;
  blockers: string[];
  warnings: string[];
};

/**
 * What sending the shop's categories to WooCommerce would do. Categories
 * sent before follow their link (renamed or moved here: renamed or moved
 * there); the others are found under their parent's WooCommerce category
 * by name (case and spacing ignored), else created. Inactive ones (or under an
 * inactive one) aren't sent, and one sent before is deleted there; so is
 * one deleted here. WooCommerce's categories never sent are left alone.
 * Existing ones keep their slug there (their URLs); new ones get ours.
 * Changes: name, parent and order (`menu_order`, our position).
 */
export function planWordPressCategorySend(
  input: CategorySendInput,
): CategorySendPlan {
  const byId = new Map(input.categories.map((c) => [c.id, c]));
  const shown = new Map<string, boolean>();
  const isShown = (category: SendCategory): boolean => {
    const known = shown.get(category.id);
    if (known !== undefined) return known;
    // Ids along the way guard against a loop (there are none here).
    shown.set(category.id, false);
    const parent = category.parentId ? byId.get(category.parentId) : null;
    const result = category.active && (!parent || isShown(parent));
    shown.set(category.id, result);
    return result;
  };

  const wooById = new Map(input.wooCategories.map((c) => [c.id, c]));
  const woo = walk(
    input.wooCategories,
    (c) => c.id,
    (c) => (c.parent === 0 ? null : c.parent),
    (a, b) => BY_TEXT.compare(a.name, b.name) || a.id - b.id,
  );
  const wooPath = new Map(woo.paths.map(({ item, path }) => [item.id, path]));

  // Links: to a category still in WooCommerce, else forgotten.
  const staleLinks: number[] = [];
  const linkOf = new Map<string, number>();
  const sentPicture = new Map<string, string | null>();
  const linkedWoo = new Set<number>();
  const deletedHere: number[] = [];
  for (const link of input.links) {
    if (!wooById.has(link.wooId)) {
      staleLinks.push(link.wooId);
      continue;
    }
    linkedWoo.add(link.wooId);
    if (link.categoryId && byId.has(link.categoryId)) {
      linkOf.set(link.categoryId, link.wooId);
      sentPicture.set(link.categoryId, link.imageKey ?? null);
    } else {
      deletedHere.push(link.wooId);
    }
  }

  // WooCommerce's unlinked categories by their parent there and name: a
  // category here is looked for under its parent's WooCommerce category,
  // so a parent renamed there doesn't hide its children.
  const unlinked = new Map<string, number>();
  const placeKey = (parentWoo: number, name: string) =>
    `${parentWoo}\u0000${nameKey(name)}`;
  for (const category of [...input.wooCategories].sort((a, b) => a.id - b.id)) {
    if (linkedWoo.has(category.id)) continue;
    const key = placeKey(category.parent, category.name);
    if (!unlinked.has(key)) unlinked.set(key, category.id);
  }

  const ours = walk(
    input.categories,
    (c) => c.id,
    (c) => c.parentId,
    (a, b) => a.position - b.position || BY_TEXT.compare(a.name, b.name),
  );

  // First pass: who is in WooCommerce as what.
  const wooOf = new Map<string, number>();
  const links: Array<{ id: string; wooId: number }> = [];
  const adopted = new Set<number>();
  // Tree order: a parent is placed before its children are looked for.
  for (const { item } of ours.paths) {
    if (!isShown(item)) continue;
    const linked = linkOf.get(item.id);
    if (linked !== undefined) {
      wooOf.set(item.id, linked);
      continue;
    }
    const parentWoo = item.parentId === null ? 0 : wooOf.get(item.parentId);
    // A parent to create has no children there yet.
    if (parentWoo === undefined) continue;
    const found = unlinked.get(placeKey(parentWoo, item.name));
    if (found !== undefined && !adopted.has(found)) {
      adopted.add(found);
      wooOf.set(item.id, found);
      links.push({ id: item.id, wooId: found });
    }
  }

  const items: WordPressCategorySendItem[] = [];
  const creates: PlannedCreate[] = [];
  const updates: PlannedUpdate[] = [];
  const deletes: Array<{ wooId: number; path: string[] }> = [];
  const item = (
    fields: Omit<WordPressCategorySendItem, 'changes'> &
      Partial<Pick<WordPressCategorySendItem, 'changes'>>,
  ) => items.push({ changes: null, ...fields });

  for (const { item: category, path } of ours.paths) {
    const wooId = wooOf.get(category.id) ?? linkOf.get(category.id) ?? null;
    if (!isShown(category)) {
      if (wooId !== null && linkOf.has(category.id)) {
        deletes.push({ wooId, path });
        item({ id: category.id, wooId, path, action: 'delete' });
      } else {
        item({ id: category.id, wooId: null, path, action: 'skip' });
      }
      continue;
    }
    if (wooId === null) {
      creates.push({
        id: category.id,
        parentId: category.parentId,
        name: category.name,
        slug: category.slug,
        position: category.position,
        path,
        image: category.image,
      });
      item({ id: category.id, wooId: null, path, action: 'create' });
      continue;
    }
    const current = wooById.get(wooId) as WooCategory;
    const parentWoo = category.parentId
      ? (wooOf.get(category.parentId) ?? null)
      : 0;
    const renamed = current.name !== category.name.trim();
    const moved = parentWoo !== current.parent;
    const reordered = current.menuOrder !== category.position;
    const adoptedHere = !linkOf.has(category.id);
    // A picture here not yet sent (found by name: never sent from here).
    const picture =
      category.image !== null &&
      (adoptedHere || sentPicture.get(category.id) !== category.image.key);
    if (renamed || moved || reordered || picture) {
      updates.push({
        id: category.id,
        wooId,
        parentId: category.parentId,
        name: category.name,
        position: category.position,
        path,
        image: picture ? category.image : null,
      });
      item({
        id: category.id,
        wooId,
        path,
        action: 'update',
        changes: {
          renamedFrom: renamed ? current.name : null,
          moved,
          reordered,
          picture,
        },
      });
    } else {
      item({
        id: category.id,
        wooId,
        path,
        action: adoptedHere ? 'link' : 'unchanged',
      });
    }
  }
  for (const wooId of deletedHere) {
    const path = wooPath.get(wooId) ?? [String(wooId)];
    deletes.push({ wooId, path });
    item({ id: null, wooId, path, action: 'delete' });
  }

  const handled = new Set([...linkedWoo, ...adopted]);
  const leftAlone = woo.paths
    .filter(({ item: category }) => !handled.has(category.id))
    .map(({ item: category, path }) => ({
      path,
      id: null,
      wooId: category.id,
    }));

  const blockers: string[] = [];
  const siblings = new Map<string, string[]>();
  for (const { item: category, path } of ours.paths) {
    if (!isShown(category)) continue;
    const key = `${category.parentId ?? ''}\u0000${nameKey(category.name)}`;
    siblings.set(key, [...(siblings.get(key) ?? []), path.join(' › ')]);
  }
  for (const paths of siblings.values()) {
    if (paths.length > 1) {
      blockers.push(
        `${paths.map((p) => `“${p}”`).join(' and ')} have one name side by side, which WordPress doesn’t allow: rename one (or make it inactive).`,
      );
    }
  }

  const warnings: string[] = [];
  if (ours.orphans.length) {
    warnings.push(
      `${ours.orphans.length} categor${ours.orphans.length === 1 ? 'y is' : 'ies are'} under a category that wasn’t found: sent as if at the top.`,
    );
  }

  const counts = {
    create: 0,
    update: 0,
    link: 0,
    unchanged: 0,
    skip: 0,
    delete: 0,
    leftAlone: leftAlone.length,
  };
  for (const { action } of items) counts[action]++;

  return {
    items,
    creates,
    updates,
    links,
    deletes,
    staleLinks,
    counts,
    leftAlone: listed(leftAlone),
    blockers,
    warnings,
  };
}

/**
 * What a plan would do, as a short hash: the preview sends it, and a send
 * goes ahead only when its own plan has the same one.
 */
export function categorySendFingerprint(plan: CategorySendPlan): string {
  const actions = {
    creates: plan.creates.map((c) => [
      c.id,
      c.parentId,
      c.name,
      c.slug,
      c.position,
      c.image?.key ?? null,
    ]),
    updates: plan.updates.map((c) => [
      c.id,
      c.wooId,
      c.parentId,
      c.name,
      c.position,
      c.image?.key ?? null,
    ]),
    links: plan.links.map((c) => [c.id, c.wooId]),
    deletes: plan.deletes.map((c) => c.wooId),
    stale: plan.staleLinks,
  };
  return createHash('sha256').update(JSON.stringify(actions)).digest('hex');
}

/** Whether a plan has anything to send. */
export function categorySendHasWork(plan: CategorySendPlan): boolean {
  return (
    plan.creates.length +
      plan.updates.length +
      plan.links.length +
      plan.deletes.length +
      plan.staleLinks.length >
    0
  );
}
