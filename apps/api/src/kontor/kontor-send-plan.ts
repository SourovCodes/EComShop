import { createHash } from 'node:crypto';
import type { KontorSendCategory, KontorSendPlan } from '@ecomshop/shared';
import type {
  KontorCategory,
  KontorCategoryAsSent,
  KontorCategoryWrite,
} from './kontor.client.js';

/** A category here, as the send needs it. */
export type SendLocalCategory = {
  id: string;
  parentId: string | null;
  name: string;
  kontorCategoryId: string | null;
};

export type KontorSendWork = KontorSendPlan & {
  /** What Kontor's upsert gets, parents before their children. */
  tree: KontorCategoryWrite[];
  /** Categories here to link to the id they get in Kontor (new ones). */
  link: { categoryId: string; kontorId: string }[];
};

/** Kontor ids are matched ignoring case, like the products' categories. */
const key = (id: string) => id.toLowerCase();

/**
 * What sending this shop's tree to Kontor would do: a full replace, so
 * Kontor's tree for the shop becomes exactly `local`. Each category is sent
 * under its Kontor id, or its own id when it has none (and then keeps that
 * as its Kontor id). Names and ids Kontor already has are sent back exactly
 * as Kontor sent them, so nothing unchanged is rewritten. `local` is listed
 * by parent, then position.
 */
export function planKontorSend(
  kontor: KontorCategoryAsSent[],
  local: SendLocalCategory[],
): KontorSendWork {
  const warnings: string[] = [];
  const blockers: string[] = [];

  const inKontor = new Map<string, KontorCategoryAsSent>();
  for (const category of kontor) {
    if (inKontor.has(key(category.id))) {
      warnings.push(
        `Kontor has the category ID ${category.id} twice: a send keeps one`,
      );
    } else inKontor.set(key(category.id), category);
  }

  if (local.length === 0) {
    blockers.push(
      'This shop has no categories here: sending would delete every category of the shop in Kontor.',
    );
  }

  // The id each category goes to Kontor under.
  const kontorIdOf = new Map<string, string>();
  const owner = new Map<string, SendLocalCategory>();
  for (const category of local) {
    const id = category.kontorCategoryId ?? category.id;
    const sentId = inKontor.get(key(id))?.sent.id ?? id;
    kontorIdOf.set(category.id, sentId);
    const other = owner.get(key(id));
    if (other) {
      blockers.push(
        `“${other.name}” and “${category.name}” both have the Kontor ID ${id}.`,
      );
    } else owner.set(key(id), category);
  }

  // Tree order: parents first, siblings by position (the input's order).
  const children = new Map<string | null, SendLocalCategory[]>();
  const ids = new Set(local.map((c) => c.id));
  for (const category of local) {
    const parent =
      category.parentId !== null && ids.has(category.parentId)
        ? category.parentId
        : null;
    children.set(parent, [...(children.get(parent) ?? []), category]);
  }
  const ordered: { category: SendLocalCategory; depth: number }[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const category of children.get(parentId) ?? []) {
      ordered.push({ category, depth });
      visit(category.id, depth + 1);
    }
  };
  visit(null, 0);

  const categories: KontorSendCategory[] = [];
  const tree: KontorCategoryWrite[] = [];
  const link: KontorSendWork['link'] = [];
  for (const { category, depth } of ordered) {
    const kontorId = kontorIdOf.get(category.id) as string;
    const parentKontorId =
      category.parentId !== null
        ? (kontorIdOf.get(category.parentId) ?? null)
        : null;
    const there = inKontor.get(key(kontorId));
    const renamed = there !== undefined && there.name !== category.name;
    const moved =
      there !== undefined &&
      (there.parentId === null ? null : key(there.parentId)) !==
        (parentKontorId === null ? null : key(parentKontorId));
    categories.push({
      categoryId: category.id,
      kontorId,
      name: category.name,
      depth,
      change: !there
        ? 'new'
        : moved
          ? 'moved'
          : renamed
            ? 'renamed'
            : 'unchanged',
      renamedFrom: renamed ? there.name : null,
      movedFrom:
        moved && there.parentId !== null
          ? (inKontor.get(key(there.parentId))?.name ?? there.parentId)
          : null,
    });
    tree.push({
      katid: kontorId,
      katidparent: parentKontorId ?? '',
      katname: there && !renamed ? there.sent.name : category.name,
    });
    if (category.kontorCategoryId === null) {
      link.push({ categoryId: category.id, kontorId });
    }
  }

  const sending = new Set(tree.map((c) => key(c.katid)));
  const deleted = [...inKontor.values()]
    .filter((c) => !sending.has(key(c.id)))
    .map((c) => ({ kontorId: c.id, name: c.name }));

  return {
    categories,
    deleted,
    counts: {
      new: categories.filter((c) => c.change === 'new').length,
      renamed: categories.filter((c) => c.renamedFrom !== null).length,
      moved: categories.filter((c) => c.change === 'moved').length,
      deleted: deleted.length,
      unchanged: categories.filter((c) => c.change === 'unchanged').length,
    },
    warnings,
    blockers,
    tree,
    link,
  };
}

/** Whether a send would change anything in Kontor. */
export function sendChanges(plan: KontorSendPlan): boolean {
  const { new: added, renamed, moved, deleted } = plan.counts;
  return added + renamed + moved + deleted > 0;
}

/** The send hashed: what Kontor would get, and what it would lose. */
export function sendFingerprint(plan: KontorSendWork): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        tree: plan.tree,
        deleted: plan.deleted.map((c) => c.kontorId),
      }),
    )
    .digest('base64url');
}

/**
 * Where Kontor's tree, read back after a send, differs from what was sent
 * (ids ignoring case, names decoded); at most `max` lines.
 */
export function sendMismatches(
  sent: KontorCategoryWrite[],
  sentNames: Map<string, string>,
  readBack: KontorCategory[],
  max = 20,
): string[] {
  const lines: string[] = [];
  const back = new Map(readBack.map((c) => [key(c.id), c]));
  for (const category of sent) {
    const there = back.get(key(category.katid.trim()));
    const name = sentNames.get(category.katid) ?? category.katname;
    if (!there) lines.push(`“${name}” is missing in Kontor`);
    else {
      if (there.name !== name) {
        lines.push(`“${name}” is called “${there.name}” in Kontor`);
      }
      const parent = category.katidparent.trim();
      if (key(there.parentId ?? '') !== key(parent)) {
        lines.push(`“${name}” has another parent in Kontor`);
      }
    }
  }
  const sentIds = new Set(sent.map((c) => key(c.katid.trim())));
  for (const category of readBack) {
    if (!sentIds.has(key(category.id))) {
      lines.push(`“${category.name}” is still in Kontor`);
    }
  }
  return lines.length > max
    ? [...lines.slice(0, max), `… and ${lines.length - max} more`]
    : lines;
}
