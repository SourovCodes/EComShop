import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Product, ProductInputData } from '@ecomshop/shared';
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  products,
  productShops,
  shops,
  type ProductRow,
} from '../db/schema.js';
import {
  FOREIGN_KEY_VIOLATION,
  INVALID_TEXT_REPRESENTATION,
  pgConstraint,
  pgErrorCode,
  UNIQUE_VIOLATION,
} from './db-errors.js';

type Db = NodePgDatabase;

@Injectable()
export class ProductsService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  /** Active products, or only archived ones; by name. */
  async list(archived = false): Promise<Product[]> {
    const which = archived
      ? isNotNull(products.archivedAt)
      : isNull(products.archivedAt);
    const rows = await this.db
      .select()
      .from(products)
      .where(which)
      .orderBy(asc(products.name));
    // The links of the same products, by a join rather than a list of ids.
    const links = await this.db
      .select({
        productId: productShops.productId,
        shopId: productShops.shopId,
      })
      .from(productShops)
      .innerJoin(products, eq(products.id, productShops.productId))
      .where(which)
      .orderBy(asc(productShops.shopId));
    const shopIds = groupByProduct(links);
    return rows.map((row) => toProduct(row, shopIds.get(row.id) ?? []));
  }

  async get(id: string): Promise<Product> {
    return this.read(this.db, id);
  }

  async create(input: ProductInputData): Promise<Product> {
    return this.write(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(products)
          .values(toColumns(input))
          .returning();
        await this.refuseArchivedShops(tx, input.shopIds);
        await this.link(tx, row.id, input.shopIds);
        return toProduct(row, [...input.shopIds].sort());
      }),
    );
  }

  /** Replaces every field, and the list of shops, in one transaction. */
  async update(id: string, input: ProductInputData): Promise<Product> {
    return this.write(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .update(products)
          .set(toColumns(input))
          .where(eq(products.id, id))
          .returning();
        if (!row) throw notFound();
        // Links that already exist may stay, even to an archived shop.
        const removed = await tx
          .delete(productShops)
          .where(eq(productShops.productId, id))
          .returning({ shopId: productShops.shopId });
        const kept = new Set(removed.map((link) => link.shopId));
        await this.refuseArchivedShops(
          tx,
          input.shopIds.filter((shopId) => !kept.has(shopId)),
        );
        await this.link(tx, id, input.shopIds);
        return toProduct(row, [...input.shopIds].sort());
      }),
    );
  }

  /** Hides the product; it keeps its shops for a restore. Repeating is fine. */
  async archive(id: string): Promise<Product> {
    const [row] = await this.db
      .update(products)
      .set({ archivedAt: sql`coalesce(${products.archivedAt}, now())` })
      .where(eq(products.id, id))
      .returning({ id: products.id });
    if (!row) throw notFound();
    return this.read(this.db, id);
  }

  /** Makes the product active again, unless another one took its SKU. */
  async restore(id: string): Promise<Product> {
    const [row] = await this.write(() =>
      this.db
        .update(products)
        .set({ archivedAt: null })
        .where(eq(products.id, id))
        .returning({ id: products.id }),
    );
    if (!row) throw notFound();
    return this.read(this.db, id);
  }

  private async read(db: Db, id: string): Promise<Product> {
    const [row] = await db.select().from(products).where(eq(products.id, id));
    if (!row) throw notFound();
    return toProduct(row, await this.shopIdsOf(db, id));
  }

  /** New links go only to active shops: archived ones are hidden. */
  private async refuseArchivedShops(db: Db, shopIds: string[]) {
    if (shopIds.length === 0) return;
    const archived = await db
      .select({ name: shops.name })
      .from(shops)
      .where(and(inArray(shops.id, shopIds), isNotNull(shops.archivedAt)));
    if (archived.length > 0) {
      throw new BadRequestException(
        `Archived shops can't get new products: ${archived
          .map((shop) => shop.name)
          .join(', ')}`,
      );
    }
  }

  private async link(db: Db, productId: string, shopIds: string[]) {
    if (shopIds.length === 0) return;
    await db
      .insert(productShops)
      .values(shopIds.map((shopId) => ({ productId, shopId })));
  }

  /** One product's shop ids, sorted so answers don't depend on insert order. */
  private async shopIdsOf(db: Db, productId: string): Promise<string[]> {
    const links = await db
      .select({ shopId: productShops.shopId })
      .from(productShops)
      .where(eq(productShops.productId, productId))
      .orderBy(asc(productShops.shopId));
    return links.map((link) => link.shopId);
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      const code = pgErrorCode(error);
      if (
        code === UNIQUE_VIOLATION &&
        pgConstraint(error) === 'products_sku_key'
      ) {
        throw new ConflictException('Another product already uses this SKU');
      }
      if (
        code === FOREIGN_KEY_VIOLATION ||
        code === INVALID_TEXT_REPRESENTATION
      ) {
        throw new BadRequestException('One of the shops doesn’t exist');
      }
      throw error;
    }
  }
}

function notFound() {
  return new NotFoundException('Product not found');
}

function groupByProduct(links: { productId: string; shopId: string }[]) {
  const byProduct = new Map<string, string[]>();
  for (const { productId, shopId } of links) {
    byProduct.set(productId, [...(byProduct.get(productId) ?? []), shopId]);
  }
  return byProduct;
}

function toColumns(input: ProductInputData) {
  return {
    sku: input.sku,
    name: input.name,
    description: input.description,
    priceB2c: input.prices.b2c,
    priceB2b: input.prices.b2b,
    priceEdu: input.prices.edu,
    stock: input.stock,
  };
}

function toProduct(row: ProductRow, shopIds: string[]): Product {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    prices: { b2c: row.priceB2c, b2b: row.priceB2b, edu: row.priceEdu },
    stock: row.stock,
    shopIds,
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}
