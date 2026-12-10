import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import type {
  KontorCategoryPlan,
  KontorCategoryPreviewAnswer,
  KontorCategorySyncResult,
} from '@ecomshop/shared';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  FOREIGN_KEY_VIOLATION,
  UNIQUE_VIOLATION,
  pgErrorCode,
} from '../catalog/db-errors.js';
import { categories, shops } from '../db/schema.js';
import {
  type LocalCategory,
  planKontorCategories,
} from './kontor-category-plan.js';
import { KontorClient } from './kontor.client.js';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Where moved and new categories go first: after every sibling. */
const AFTER_SIBLINGS = 1_000_000;
/** Rows per insert: well under PostgreSQL's 65535 parameters. */
const INSERT_CHUNK = 1000;

/** Syncing a shop's categories from Kontor: what it would change, and doing it. */
@Injectable()
export class KontorCategoriesService {
  private readonly logger = new Logger(KontorCategoriesService.name);

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly kontor: KontorClient,
    private readonly disk: StorageDisk,
  ) {}

  /** Reads the shop's categories from Kontor and plans the sync. */
  async preview(shopId: string): Promise<KontorCategoryPreviewAnswer> {
    const kontorShopId = await this.kontorShopId(this.db, shopId);
    const kontor = await this.kontor.categories(kontorShopId);
    const local = await this.localCategories(this.db, shopId);
    return { kontorShopId, ...planKontorCategories(kontor, local) };
  }

  /**
   * Reads Kontor again and applies the plan in one transaction, with the
   * shop's tree locked: moves, renames, deletes the empty categories Kontor
   * no longer has and adds the new ones (active, after their siblings).
   * Nothing changes when anything fails.
   */
  async sync(shopId: string): Promise<KontorCategorySyncResult> {
    const kontorShopId = await this.kontorShopId(this.db, shopId);
    // Asked before the transaction: no lock is held while Kontor answers.
    const kontor = await this.kontor.categories(kontorShopId);
    let filesToDelete: string[] = [];
    const result = await this.db
      .transaction(async (tx) => {
        await tx
          .select({ id: shops.id })
          .from(shops)
          .where(eq(shops.id, shopId))
          .for('update');
        if ((await this.kontorShopId(tx, shopId)) !== kontorShopId) {
          throw new ConflictException(
            'The shop’s Kontor shop ID changed meanwhile. Try again.',
          );
        }
        const plan = planKontorCategories(
          kontor,
          await this.localCategories(tx, shopId),
        );
        if (plan.blockers.length > 0) {
          throw new ConflictException(plan.blockers.join(' '));
        }
        filesToDelete = await this.apply(tx, shopId, plan);
        return { counts: plan.counts, warnings: plan.warnings };
      })
      .catch((error: unknown) => {
        const code = pgErrorCode(error);
        if (code === UNIQUE_VIOLATION || code === FOREIGN_KEY_VIOLATION) {
          throw new ConflictException(
            'The categories changed while syncing. Try again.',
          );
        }
        throw error;
      });
    if (filesToDelete.length > 0) await this.deleteFiles(filesToDelete);
    return result;
  }

  /** Makes the plan's changes; answers the deleted categories' files. */
  private async apply(
    tx: Tx,
    shopId: string,
    plan: KontorCategoryPlan,
  ): Promise<string[]> {
    // Each Kontor category's id here: existing ones now, new ones below.
    const idOf = new Map<string, string>();
    for (const category of plan.categories) {
      if (category.categoryId !== null) {
        idOf.set(category.kontorId, category.categoryId);
      }
    }
    const moving = plan.categories.filter((c) => c.moved);
    const parentOf = (parentKontorId: string | null) => {
      if (parentKontorId === null) return null;
      const id = idOf.get(parentKontorId);
      // Parents come first in the plan, so they have an id by now.
      if (id === undefined) throw new Error(`No parent ${parentKontorId}`);
      return id;
    };

    // 1. Park the categories that move at the top level, under a slug no
    // other category has, so nothing clashes on the way.
    if (moving.length > 0) {
      await tx
        .update(categories)
        .set({
          parentId: null,
          slug: sql`'kontor-sync-' || ${categories.id}`,
        })
        .where(
          inArray(
            categories.id,
            moving.map((c) => c.categoryId as string),
          ),
        );
    }

    // 2. Delete the empty ones Kontor no longer has. One statement: the
    // parent links are checked at its end. Their slugs are free from here.
    const deletable = plan.removed
      .filter((c) => c.deletable)
      .map((c) => c.categoryId);
    let files: string[] = [];
    if (deletable.length > 0) {
      const deleted = await tx
        .delete(categories)
        .where(inArray(categories.id, deletable))
        .returning({
          imageKey: categories.imageKey,
          imageThumbnailKey: categories.imageThumbnailKey,
        });
      files = deleted.flatMap((row) =>
        [row.imageKey, row.imageThumbnailKey].filter(
          (key): key is string => key !== null,
        ),
      );
    }

    // 3. Add the new ones, parents first (ids made here, so a child can
    // name its parent in the same insert).
    let order = 0;
    const rows = [];
    for (const category of plan.categories) {
      if (category.categoryId !== null) continue;
      const id = randomUUID();
      idOf.set(category.kontorId, id);
      rows.push({
        id,
        shopId,
        parentId: parentOf(category.parentKontorId),
        position: AFTER_SIBLINGS + order++,
        name: category.name,
        slug: category.slug,
        active: true,
        kontorCategoryId: category.kontorId,
      });
    }
    for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
      await tx
        .insert(categories)
        .values(rows.slice(start, start + INSERT_CHUNK));
    }

    // 4. Renames, and the moved ones to their places with their own slugs.
    for (const category of plan.categories) {
      if (category.categoryId === null) continue;
      if (!category.moved && category.renamedFrom === null) continue;
      await tx
        .update(categories)
        .set({
          name: category.name,
          ...(category.moved && {
            parentId: parentOf(category.parentKontorId),
            slug: category.slug,
            position: AFTER_SIBLINGS + order++,
          }),
        })
        .where(eq(categories.id, category.categoryId));
    }

    // 5. Number every level 0…n-1 again, keeping the order: the ones
    // there before first, then moved and new ones in Kontor's order.
    if (moving.length > 0 || rows.length > 0 || deletable.length > 0) {
      await tx.execute(sql`
        update categories c set position = r.position
        from (
          select id, (row_number() over (
            partition by parent_id order by position, id
          ) - 1)::int as position
          from categories where shop_id = ${shopId}
        ) r
        where c.id = r.id and c.position <> r.position
      `);
    }
    return files;
  }

  private async kontorShopId(db: Db | Tx, shopId: string): Promise<string> {
    const [shop] = await db
      .select({ kontorShopId: shops.kontorShopId })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
    if (!shop.kontorShopId) {
      throw new ConflictException(
        'This shop has no Kontor shop ID: add it in the shop’s settings',
      );
    }
    return shop.kontorShopId;
  }

  private localCategories(
    db: Db | Tx,
    shopId: string,
  ): Promise<LocalCategory[]> {
    return (
      db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          name: categories.name,
          slug: categories.slug,
          kontorCategoryId: categories.kontorCategoryId,
          productCount: sql<number>`(
            select count(*) from product_categories link
            where link.category_id = "categories"."id"
          )`.mapWith(Number),
        })
        .from(categories)
        .where(eq(categories.shopId, shopId))
        // As the tree lists them, so removed ones show in a steady order.
        .orderBy(
          sql`${categories.parentId} nulls first`,
          asc(categories.position),
          asc(categories.id),
        )
    );
  }

  private async deleteFiles(keys: string[]) {
    try {
      await this.disk.delete(keys);
    } catch (error) {
      this.logger.error(
        `Could not delete ${keys.join(', ')}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
