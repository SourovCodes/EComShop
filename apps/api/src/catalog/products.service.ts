import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Product, ProductInputData } from '@ecomshop/shared';
import { asc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { products, productShops, type ProductRow } from '../db/schema.js';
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

  /** Every product with its shop ids, by name. */
  async list(): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .orderBy(asc(products.name));
    const links = await this.db
      .select()
      .from(productShops)
      .orderBy(asc(productShops.shopId));
    const shopIds = new Map<string, string[]>();
    for (const { productId, shopId } of links) {
      shopIds.set(productId, [...(shopIds.get(productId) ?? []), shopId]);
    }
    return rows.map((row) => toProduct(row, shopIds.get(row.id) ?? []));
  }

  async get(id: string): Promise<Product> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(eq(products.id, id));
    if (!row) throw notFound();
    return toProduct(row, await this.shopIdsOf(this.db, id));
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
  };
}
