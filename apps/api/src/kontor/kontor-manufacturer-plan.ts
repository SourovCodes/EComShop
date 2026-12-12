import { createHash } from 'node:crypto';
import {
  MANUFACTURER_NAME_MAX,
  type KontorManufacturerPlan,
  type KontorManufacturerPreview,
  type KontorRemovedManufacturer,
} from '@ecomshop/shared';
import type { KontorManufacturer } from './kontor.client.js';

/** A manufacturer here, with how many products have it. */
export type LocalManufacturer = {
  id: string;
  kontorId: string;
  name: string;
  inKontor: boolean;
  productCount: number;
  /** Whether it has a picture set here (its key, or null). */
  imageKey: string | null;
};

/** Names: numbers by value, Ä with A (like natural_de here). */
const BY_NAME = new Intl.Collator('de-CH', { numeric: true });

/**
 * What syncing manufacturers from Kontor would do: add the new ones,
 * rename the ones whose name changed, take back ones Kontor has again,
 * and for each one Kontor no longer has, delete it when no product has it
 * and it has no picture (otherwise keep it, marked not in Kontor). Ids match exactly ("075" and
 * "75" differ). An id sent twice keeps its first row; an empty name takes
 * the id; a name too long is cut; each with a warning. When Kontor sends
 * none at all, nothing counts as deletable.
 */
export function planKontorManufacturers(
  kontor: KontorManufacturer[],
  local: LocalManufacturer[],
): KontorManufacturerPlan {
  const warnings: string[] = [];
  const byKontorId = new Map(local.map((each) => [each.kontorId, each]));
  const seen = new Set<string>();
  const manufacturers: KontorManufacturerPreview[] = [];
  for (const row of kontor) {
    if (seen.has(row.id)) {
      warnings.push(
        `Kontor sent manufacturer ${row.id} more than once; the first is used.`,
      );
      continue;
    }
    seen.add(row.id);
    let name = row.name;
    if (!name) {
      warnings.push(
        `Kontor's manufacturer ${row.id} has no name; its id is used.`,
      );
      name = row.id;
    }
    if (name.length > MANUFACTURER_NAME_MAX) {
      warnings.push(
        `Kontor's manufacturer ${row.id} has a name longer than ${MANUFACTURER_NAME_MAX} characters; it is cut.`,
      );
      name = name.slice(0, MANUFACTURER_NAME_MAX).trimEnd();
    }
    const here = byKontorId.get(row.id);
    manufacturers.push({
      kontorId: row.id,
      name,
      manufacturerId: here?.id ?? null,
      renamedFrom: here && here.name !== name ? here.name : null,
      returned: here ? !here.inKontor : false,
    });
  }
  manufacturers.sort(
    (a, b) =>
      BY_NAME.compare(a.name, b.name) || a.kontorId.localeCompare(b.kontorId),
  );

  const removed: KontorRemovedManufacturer[] = local
    .filter((each) => !seen.has(each.kontorId))
    .map((each) => ({
      manufacturerId: each.id,
      name: each.name,
      kontorId: each.kontorId,
      productCount: each.productCount,
      hasImage: each.imageKey !== null,
      // A picture is the admin's work, so it keeps the manufacturer too.
      deletable:
        kontor.length > 0 && each.productCount === 0 && each.imageKey === null,
      alreadyKept: !each.inKontor,
    }))
    .sort(
      (a, b) =>
        BY_NAME.compare(a.name, b.name) || a.kontorId.localeCompare(b.kontorId),
    );

  const counts = {
    new: manufacturers.filter((each) => !each.manufacturerId).length,
    // One back in Kontor under a new name counts once, as back (its row
    // still shows the old name).
    renamed: manufacturers.filter(
      (each) => each.renamedFrom !== null && !each.returned,
    ).length,
    returned: manufacturers.filter((each) => each.returned).length,
    unchanged: manufacturers.filter(
      (each) => each.manufacturerId && !each.renamedFrom && !each.returned,
    ).length,
    deleted: removed.filter((each) => each.deletable).length,
    kept: removed.filter((each) => !each.deletable).length,
  };
  return { manufacturers, removed, counts, warnings };
}

/** A hash of what the plan would do, so a sync does exactly what was shown. */
export function manufacturerPlanFingerprint(
  plan: KontorManufacturerPlan,
): string {
  const actions = {
    manufacturers: plan.manufacturers.map((m) => [
      m.kontorId,
      m.name,
      m.manufacturerId,
      m.renamedFrom,
      m.returned,
    ]),
    removed: plan.removed.map((m) => [m.manufacturerId, m.deletable]),
  };
  return createHash('sha256').update(JSON.stringify(actions)).digest('hex');
}
