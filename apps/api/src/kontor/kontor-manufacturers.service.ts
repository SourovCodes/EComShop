import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type {
  KontorManufacturerPreviewAnswer,
  KontorManufacturerSyncResult,
} from '@ecomshop/shared';
import { eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  FOREIGN_KEY_VIOLATION,
  UNIQUE_VIOLATION,
  pgErrorCode,
} from '../catalog/db-errors.js';
import {
  listManufacturers,
  lockManufacturerSync,
} from '../catalog/manufacturers.service.js';
import { manufacturers } from '../db/schema.js';
import {
  manufacturerPlanFingerprint,
  planKontorManufacturers,
} from './kontor-manufacturer-plan.js';
import { KontorClient } from './kontor.client.js';

type Db = NodePgDatabase;

/** Rows per insert: well under PostgreSQL's 65535 parameters. */
const INSERT_CHUNK = 1000;

/** Syncing manufacturers from Kontor: what it would change, and doing it. */
@Injectable()
export class KontorManufacturersService {
  private readonly logger = new Logger(KontorManufacturersService.name);

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly kontor: KontorClient,
  ) {}

  /** Reads Kontor's manufacturers and plans the sync. Changes nothing. */
  async preview(): Promise<KontorManufacturerPreviewAnswer> {
    const kontor = await this.kontor.manufacturers();
    const plan = planKontorManufacturers(
      kontor,
      await listManufacturers(this.db),
    );
    return { ...plan, fingerprint: manufacturerPlanFingerprint(plan) };
  }

  /**
   * Reads Kontor again and applies the plan in one transaction, one sync
   * at a time: adds, renames, takes back, deletes the unused ones Kontor no
   * longer has and marks the used ones as kept. `fingerprint` is the
   * preview's: when the plan differs from what the admin saw, nothing is
   * done (409). null applies whatever the plan is now (the product sync
   * does this first, so every product's manufacturer is here).
   */
  async sync(
    fingerprint: string | null,
  ): Promise<KontorManufacturerSyncResult> {
    // Asked before the transaction: no lock is held while Kontor answers.
    const kontor = await this.kontor.manufacturers();
    try {
      return await this.db.transaction(async (tx) => {
        // One sync at a time, and no picture changes meanwhile (so one
        // with a picture is never deleted: the plan keeps it).
        await lockManufacturerSync(tx);
        const plan = planKontorManufacturers(
          kontor,
          await listManufacturers(tx),
        );
        // null: the product sync, which applies what Kontor has now.
        if (
          fingerprint !== null &&
          manufacturerPlanFingerprint(plan) !== fingerprint
        ) {
          throw new ConflictException(
            'Kontor or the manufacturers here changed since the preview: look at the new one and sync again',
          );
        }
        const added = plan.manufacturers.filter((m) => !m.manufacturerId);
        for (let i = 0; i < added.length; i += INSERT_CHUNK) {
          await tx
            .insert(manufacturers)
            .values(
              added
                .slice(i, i + INSERT_CHUNK)
                .map((m) => ({ kontorId: m.kontorId, name: m.name })),
            );
        }
        for (const m of plan.manufacturers) {
          if (m.manufacturerId && (m.renamedFrom !== null || m.returned)) {
            await tx
              .update(manufacturers)
              .set({ name: m.name, inKontor: true })
              .where(eq(manufacturers.id, m.manufacturerId));
          }
        }
        const deletable = plan.removed
          .filter((m) => m.deletable)
          .map((m) => m.manufacturerId);
        if (deletable.length > 0) {
          await tx
            .delete(manufacturers)
            .where(inArray(manufacturers.id, deletable));
        }
        const kept = plan.removed
          .filter((m) => !m.deletable && !m.alreadyKept)
          .map((m) => m.manufacturerId);
        if (kept.length > 0) {
          await tx
            .update(manufacturers)
            .set({ inKontor: false })
            .where(inArray(manufacturers.id, kept));
        }
        return { counts: plan.counts, warnings: plan.warnings };
      });
    } catch (error) {
      // A product given a manufacturer being deleted (product saves don't
      // wait for this lock).
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        throw new ConflictException(
          'A product was just given a manufacturer being deleted: look again and sync',
        );
      }
      // Can't happen with one sync at a time; would be a bug.
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        this.logger.error(
          `Manufacturer sync hit a unique violation: ${String(error)}`,
        );
      }
      throw error;
    }
  }
}
