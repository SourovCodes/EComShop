import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type {
  Category,
  CategoryInputData,
  CategoryOrderInput,
} from '@ecomshop/shared';
import { and, asc, count, eq, isNull, sql, type SQL } from 'drizzle-orm';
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
  childCount: sql<number>`(
    select count(*) from categories child
    where child.parent_id = "categories"."id"
  )`.mapWith(Number),
  productCount: sql<number>`(
    select count(*) from product_categories link
    where link.category_id = "categories"."id"
  )`.mapWith(Number),
};

/**
 * Each shop's category tree. Changes to a shop's tree lock the shop's row,
 * so positions stay 0…n-1 among siblings and no move makes a loop.
 */
@Injectable()
export class CategoriesService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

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
    return row;
  }

  /** Adds a category after its siblings. */
  async create(shopId: string, input: CategoryInputData): Promise<Category> {
    const id = await this.write(() =>
      this.db.transaction(async (tx) => {
        await this.lockShop(tx, shopId);
        if (input.parentId) await this.findIn(tx, shopId, input.parentId);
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

  /** Only an empty category: no subcategories and no products in it. */
  async remove(shopId: string, id: string): Promise<void> {
    try {
      await this.removeEmpty(shopId, id);
    } catch (error) {
      // A product put in it after the check below (linking doesn't wait
      // for the shop's lock): the same answer as the check gives.
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        throw new ConflictException('It has products in it now');
      }
      throw error;
    }
  }

  private async removeEmpty(shopId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.lockShop(tx, shopId);
      const current = await this.findIn(tx, shopId, id, categoryNotFound);
      const [{ children }] = await tx
        .select({ children: count() })
        .from(categories)
        .where(eq(categories.parentId, id));
      if (children > 0) {
        throw new ConflictException(
          `It has ${children} ${children === 1 ? 'subcategory' : 'subcategories'}: move or delete ${children === 1 ? 'it' : 'them'} first`,
        );
      }
      const [{ linked }] = await tx
        .select({ linked: count() })
        .from(productCategories)
        .where(eq(productCategories.categoryId, id));
      if (linked > 0) {
        throw new ConflictException(
          `It has ${linked} ${linked === 1 ? 'product' : 'products'} in it`,
        );
      }
      await tx.delete(categories).where(eq(categories.id, id));
      await this.closeGap(tx, current);
    });
  }

  private all(db: Db | Tx, shopId: string): Promise<Category[]> {
    return db
      .select(columns)
      .from(categories)
      .where(eq(categories.shopId, shopId))
      .orderBy(
        sql`${categories.parentId} nulls first`,
        asc(categories.position),
        asc(categories.id),
      );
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
