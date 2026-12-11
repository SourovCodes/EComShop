import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  CATEGORY_MAX,
  type Category,
  type CategoryInputData,
  type CategoryOrderInput,
  type CategoryTreeInput,
} from '@ecomshop/shared';
import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNull,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  categories,
  productCategories,
  shops,
  type CategoryRow,
} from '../db/schema.js';
import {
  FOREIGN_KEY_VIOLATION,
  pgConstraint,
  pgErrorCode,
  UNIQUE_VIOLATION,
} from './db-errors.js';
import { prepareImage } from './image-processing.js';

/** Keys are unique per upload, so their files never change. */
const CACHE_FOREVER = 'public, max-age=31536000, immutable';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Names spelled out: inside a one-table select Drizzle leaves column names
// unqualified, so "id" would read as the inner table's own.
const columns = {
  id: categories.id,
  shopId: categories.shopId,
  parentId: categories.parentId,
  position: categories.position,
  name: categories.name,
  slug: categories.slug,
  active: categories.active,
  imageKey: categories.imageKey,
  imageThumbnailKey: categories.imageThumbnailKey,
  imageWidth: categories.imageWidth,
  imageHeight: categories.imageHeight,
  kontorCategoryId: categories.kontorCategoryId,
  childCount: sql<number>`(
    select count(*) from categories child
    where child.parent_id = "categories"."id"
  )`.mapWith(Number),
  productCount: sql<number>`(
    select count(*) from product_categories link
    where link.category_id = "categories"."id"
  )`.mapWith(Number),
};

/** A row as `columns` selects it. */
type Selected = Omit<Category, 'image'> & {
  imageKey: string | null;
  imageThumbnailKey: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
};

/**
 * Each shop's category tree. Changes to a shop's tree lock the shop's row,
 * so positions stay 0…n-1 among siblings and no move makes a loop.
 */
@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly disk: StorageDisk,
  ) {}

  /** Every category of the shop, by parent, then position. */
  async list(shopId: string): Promise<Category[]> {
    await this.assertShop(this.db, shopId);
    return this.all(this.db, shopId);
  }

  async get(shopId: string, id: string): Promise<Category> {
    const [row] = await this.db
      .select(columns)
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.shopId, shopId)));
    if (!row) throw categoryNotFound();
    return this.toCategory(row);
  }

  /**
   * Sets or replaces the category's picture (checked and resized like a
   * product image); the old files are deleted after.
   */
  async setImage(shopId: string, id: string, file: Buffer): Promise<Category> {
    await this.get(shopId, id); // fail fast, before the work
    const image = await prepareImage(file);
    const name = crypto.randomUUID();
    const key = `categories/${id}/${name}.${image.extension}`;
    const thumbnailKey = `categories/${id}/${name}-thumb.webp`;
    await this.disk.put(key, image.original, {
      contentType: image.contentType,
      cacheControl: CACHE_FOREVER,
    });
    let old: CategoryRow;
    try {
      await this.disk.put(thumbnailKey, image.thumbnail, {
        contentType: 'image/webp',
        cacheControl: CACHE_FOREVER,
      });
      old = await this.db.transaction(async (tx) => {
        const row = await this.lockCategory(tx, shopId, id);
        await tx
          .update(categories)
          .set({
            imageKey: key,
            imageThumbnailKey: thumbnailKey,
            imageWidth: image.width,
            imageHeight: image.height,
          })
          .where(eq(categories.id, id));
        return row;
      });
    } catch (error) {
      await this.deleteFiles([key, thumbnailKey]);
      throw error;
    }
    await this.deleteImageFiles(old);
    return this.get(shopId, id);
  }

  /** Takes the picture away (nothing to do if there is none). */
  async removeImage(shopId: string, id: string): Promise<void> {
    const old = await this.db.transaction(async (tx) => {
      const row = await this.lockCategory(tx, shopId, id);
      await tx
        .update(categories)
        .set({
          imageKey: null,
          imageThumbnailKey: null,
          imageWidth: null,
          imageHeight: null,
        })
        .where(eq(categories.id, id));
      return row;
    });
    await this.deleteImageFiles(old);
  }

  /** Adds a category after its siblings. */
  async create(shopId: string, input: CategoryInputData): Promise<Category> {
    const id = await this.write(() =>
      this.db.transaction(async (tx) => {
        await this.lockShop(tx, shopId);
        if (input.parentId) await this.findIn(tx, shopId, input.parentId);
        const [{ total }] = await tx
          .select({ total: count() })
          .from(categories)
          .where(eq(categories.shopId, shopId));
        if (total >= CATEGORY_MAX) {
          throw new ConflictException(
            `A shop can have at most ${CATEGORY_MAX} categories`,
          );
        }
        const [row] = await tx
          .insert(categories)
          .values({
            shopId,
            parentId: input.parentId,
            position: await this.siblingCount(tx, shopId, input.parentId),
            name: input.name,
            slug: input.slug,
            active: input.active,
          })
          .returning({ id: categories.id });
        return row.id;
      }),
    );
    return this.get(shopId, id);
  }

  /** Replaces every field; a new parent puts it after its new siblings. */
  async update(
    shopId: string,
    id: string,
    input: CategoryInputData,
  ): Promise<Category> {
    await this.write(() =>
      this.db.transaction(async (tx) => {
        await this.lockShop(tx, shopId);
        const current = await this.findIn(tx, shopId, id, categoryNotFound);
        const moved = current.parentId !== input.parentId;
        if (moved && input.parentId) {
          await this.assertNotInside(tx, shopId, id, input.parentId);
        }
        await tx
          .update(categories)
          .set({
            name: input.name,
            slug: input.slug,
            active: input.active,
            ...(moved && {
              parentId: input.parentId,
              position: await this.siblingCount(tx, shopId, input.parentId),
            }),
          })
          .where(eq(categories.id, id));
        if (moved) await this.closeGap(tx, current);
      }),
    );
    return this.get(shopId, id);
  }

  /** `ids`: every category under `parentId` once, in the new order. */
  async reorder(
    shopId: string,
    order: CategoryOrderInput,
  ): Promise<Category[]> {
    return this.db.transaction(async (tx) => {
      await this.lockShop(tx, shopId);
      if (order.parentId) await this.findIn(tx, shopId, order.parentId);
      const siblings = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(siblingsOf(shopId, order.parentId));
      const known = new Set(siblings.map((row) => row.id));
      if (
        order.ids.length !== known.size ||
        new Set(order.ids).size !== order.ids.length ||
        !order.ids.every((id) => known.has(id))
      ) {
        throw new BadRequestException(
          'Send every category under this parent once, in the new order',
        );
      }
      for (const [position, id] of order.ids.entries()) {
        await tx
          .update(categories)
          .set({ position })
          .where(eq(categories.id, id));
      }
      return this.all(tx, shopId);
    });
  }

  /**
   * Gives every category of the shop its parent and place at once. Refused
   * (400) unless each comes once and after its parent; 409 when two
   * siblings would share a slug.
   */
  async arrange(shopId: string, tree: CategoryTreeInput): Promise<Category[]> {
    return this.db.transaction(async (tx) => {
      await this.lockShop(tx, shopId);
      const rows = await tx
        .select({
          id: categories.id,
          name: categories.name,
          slug: categories.slug,
          parentId: categories.parentId,
          position: categories.position,
        })
        .from(categories)
        .where(eq(categories.shopId, shopId));
      const byId = new Map(rows.map((row) => [row.id, row]));
      const seen = new Set<string>();
      for (const item of tree.items) {
        if (!byId.has(item.id) || seen.has(item.id)) break;
        // A parent listed earlier: in this shop, and never under itself.
        if (item.parentId !== null && !seen.has(item.parentId)) break;
        seen.add(item.id);
      }
      if (seen.size !== tree.items.length || seen.size !== rows.length) {
        throw new BadRequestException(
          'The categories changed meanwhile (here or elsewhere): discard your changes and make them again',
        );
      }

      // Places among siblings, and no two siblings with one slug.
      const next = new Map<string | null, number>();
      const slugs = new Map<string, string>();
      const placed = tree.items.map(({ id, parentId }) => {
        const row = byId.get(id)!;
        const position = next.get(parentId) ?? 0;
        next.set(parentId, position + 1);
        const key = `${parentId}/${row.slug}`;
        const other = slugs.get(key);
        if (other !== undefined) {
          const where = parentId
            ? `under “${byId.get(parentId)!.name}”`
            : 'on the top level';
          throw new ConflictException(
            `“${other}” and “${row.name}” would have the same address ${where}: change one slug first`,
          );
        }
        slugs.set(key, row.name);
        return { id, parentId, position, moved: parentId !== row.parentId };
      });

      // A moved category first goes under itself, where its slug clashes
      // with nothing; then each goes to its place. At every step the rows
      // in their final places are a part of the checked tree, so the
      // unique slug constraint holds throughout.
      // Two statements, whatever the size of the tree.
      const moved = placed.filter((each) => each.moved).map(({ id }) => id);
      if (moved.length > 0) {
        await tx
          .update(categories)
          .set({ parentId: sql`${categories.id}` })
          .where(inArray(categories.id, moved));
      }
      const changed = placed.filter(
        (each) => each.moved || each.position !== byId.get(each.id)!.position,
      );
      if (changed.length > 0) {
        const values = sql.join(
          changed.map(
            ({ id, parentId, position }) =>
              sql`(${id}::uuid, ${parentId}::uuid, ${position}::integer)`,
          ),
          sql`, `,
        );
        await tx.execute(sql`
          update categories
          set parent_id = placed.parent_id, position = placed.position,
            updated_at = now()
          from (values ${values}) as placed (id, parent_id, position)
          where categories.id = placed.id
        `);
      }
      return this.all(tx, shopId);
    });
  }

  /**
   * Deletes the category with every category under it. Their products
   * stay; they're only taken out of these categories.
   */
  async remove(shopId: string, id: string): Promise<void> {
    try {
      await this.removeBranch(shopId, id);
    } catch (error) {
      // A product put in one of them after the links were taken away
      // (linking doesn't wait for the shop's lock).
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        throw new ConflictException('A product was just put in it: try again');
      }
      throw error;
    }
  }

  private async removeBranch(shopId: string, id: string): Promise<void> {
    const removed = await this.db.transaction(async (tx) => {
      await this.lockShop(tx, shopId);
      const current = await this.findIn(tx, shopId, id, categoryNotFound);
      // The category and everything under it (the shop's lock keeps the
      // tree still meanwhile).
      const { rows } = await tx.execute<{ id: string }>(sql`
        with recursive branch(id) as (
          select ${id}::uuid
          union all
          select c.id from ${categories} c join branch b on c.parent_id = b.id
        )
        select id from branch`);
      const ids = rows.map((row) => row.id);
      await tx
        .delete(productCategories)
        .where(inArray(productCategories.categoryId, ids));
      // The rows as deleted: a picture may have changed since the tree was
      // read (picture changes lock the row, not the shop). Parent links
      // are checked at the end of the statement.
      const deleted = await tx
        .delete(categories)
        .where(inArray(categories.id, ids))
        .returning();
      await this.closeGap(tx, current);
      return deleted;
    });
    // Every picture's files in one request.
    const keys = removed.flatMap((row) =>
      [row.imageKey, row.imageThumbnailKey].filter(
        (key): key is string => key !== null,
      ),
    );
    if (keys.length > 0) await this.deleteFiles(keys);
  }

  private async all(db: Db | Tx, shopId: string): Promise<Category[]> {
    const rows = await db
      .select(columns)
      .from(categories)
      .where(eq(categories.shopId, shopId))
      .orderBy(
        sql`${categories.parentId} nulls first`,
        asc(categories.position),
        asc(categories.id),
      );
    return rows.map((row) => this.toCategory(row));
  }

  private toCategory({
    imageKey,
    imageThumbnailKey,
    imageWidth,
    imageHeight,
    ...rest
  }: Selected): Category {
    return {
      ...rest,
      image:
        imageKey && imageThumbnailKey && imageWidth && imageHeight
          ? {
              url: this.disk.url(imageKey),
              thumbnailUrl: this.disk.url(imageThumbnailKey),
              width: imageWidth,
              height: imageHeight,
            }
          : null,
    };
  }

  /** A category of this shop, locked against other picture changes. */
  private async lockCategory(
    tx: Tx,
    shopId: string,
    id: string,
  ): Promise<CategoryRow> {
    const [row] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.shopId, shopId)))
      .for('update');
    if (!row) throw categoryNotFound();
    return row;
  }

  /** After the commit: a failure leaves unused files, not a broken image. */
  private async deleteImageFiles(row: CategoryRow) {
    const keys = [row.imageKey, row.imageThumbnailKey].filter(
      (key): key is string => key !== null,
    );
    if (keys.length > 0) await this.deleteFiles(keys);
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

  private async assertShop(db: Db | Tx, shopId: string) {
    const [row] = await db
      .select({ id: shops.id })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!row) throw new NotFoundException('Shop not found');
  }

  /** Waits for other changes to the shop's tree. */
  private async lockShop(tx: Tx, shopId: string) {
    const [row] = await tx
      .select({ id: shops.id })
      .from(shops)
      .where(eq(shops.id, shopId))
      .for('update');
    if (!row) throw new NotFoundException('Shop not found');
  }

  /** A category of this shop; a parent from elsewhere is a bad request. */
  private async findIn(
    tx: Tx,
    shopId: string,
    id: string,
    missing: () => Error = () =>
      new BadRequestException('The parent category is not in this shop'),
  ): Promise<CategoryRow> {
    const [row] = await tx
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.shopId, shopId)));
    if (!row) throw missing();
    return row;
  }

  /** Refuses a parent that is the category itself or one under it. */
  private async assertNotInside(
    tx: Tx,
    shopId: string,
    id: string,
    parentId: string,
  ) {
    await this.findIn(tx, shopId, parentId);
    // The new parent's ancestors, itself included.
    const result = await tx.execute<{ id: string }>(sql`
      with recursive up as (
        select id, parent_id from categories where id = ${parentId}
        -- union, not union all: stops even if a loop got in some other way
        union
        select c.id, c.parent_id from categories c join up on c.id = up.parent_id
      )
      select id from up
    `);
    if (result.rows.some((row) => row.id === id)) {
      throw new BadRequestException(
        'A category can’t go under itself or one of its subcategories',
      );
    }
  }

  private async siblingCount(
    tx: Tx,
    shopId: string,
    parentId: string | null,
  ): Promise<number> {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(categories)
      .where(siblingsOf(shopId, parentId));
    return total;
  }

  /** Moves up the siblings that came after a category that left. */
  private async closeGap(tx: Tx, left: CategoryRow) {
    await tx
      .update(categories)
      .set({ position: sql`${categories.position} - 1` })
      .where(
        and(
          siblingsOf(left.shopId, left.parentId),
          sql`${categories.position} > ${left.position}`,
        ),
      );
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      if (
        pgErrorCode(error) === UNIQUE_VIOLATION &&
        pgConstraint(error) === 'categories_sibling_slug_key'
      ) {
        throw new ConflictException(
          'Another category at this level already uses this slug',
        );
      }
      throw error;
    }
  }
}

function siblingsOf(shopId: string, parentId: string | null): SQL | undefined {
  return and(
    eq(categories.shopId, shopId),
    parentId ? eq(categories.parentId, parentId) : isNull(categories.parentId),
  );
}

function categoryNotFound() {
  return new NotFoundException('Category not found');
}
