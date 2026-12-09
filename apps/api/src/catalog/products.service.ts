import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Product, ProductInputData } from '@ecomshop/shared';
import { asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { products, productShops, type ProductRow } from '../db/schema.js';
import {
  FOREIGN_KEY_VIOLATION,
  INVALID_TEXT_REPRESENTATION,
  pgErrorCode,
  UNIQUE_VIOLATION,
} from './db-errors.js';

type Db = NodePgDatabase;

@Injectable()
export class ProductsService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  /** Active products, or only archived ones; by name. */
  async list(archived = false): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .where(
        archived ? isNotNull(products.archivedAt) : isNull(products.archivedAt),
      )
      .orderBy(asc(products.name));
    const shopIds = await this.shopIdsOf(
      this.db,
      rows.map((row) => row.id),
    );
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
        await tx.delete(productShops).where(eq(productShops.productId, id));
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
    const shopIds = await this.shopIdsOf(db, [id]);
    return toProduct(row, shopIds.get(id) ?? []);
  }

  private async link(db: Db, productId: string, shopIds: string[]) {
    if (shopIds.length === 0) return;
    await db
      .insert(productShops)
      .values(shopIds.map((shopId) => ({ productId, shopId })));
  }

  /** Shop ids per product, sorted so answers don't depend on insert order. */
  private async shopIdsOf(db: Db, ids: string[]) {
    const byProduct = new Map<string, string[]>();
    if (ids.length === 0) return byProduct;
    const links = await db
      .select()
      .from(productShops)
      .where(inArray(productShops.productId, ids))
      .orderBy(asc(productShops.shopId));
    for (const { productId, shopId } of links) {
      byProduct.set(productId, [...(byProduct.get(productId) ?? []), shopId]);
    }
    return byProduct;
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      const code = pgErrorCode(error);
      if (code === UNIQUE_VIOLATION) {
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
