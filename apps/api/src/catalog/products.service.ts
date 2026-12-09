import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  LONG_DESCRIPTION_MAX_LENGTH,
  type Product,
  type ProductInputData,
} from '@ecomshop/shared';
import { asc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { products, type ProductRow } from '../db/schema.js';
import { pgConstraint, pgErrorCode, UNIQUE_VIOLATION } from './db-errors.js';
import { cleanLongDescription } from './long-description.js';

@Injectable()
export class ProductsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** Every product, by name. */
  async list(): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .orderBy(asc(products.name));
    return rows.map(toProduct);
  }

  async get(id: string): Promise<Product> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(eq(products.id, id));
    if (!row) throw notFound();
    return toProduct(row);
  }

  async create(input: ProductInputData): Promise<Product> {
    const [row] = await this.write(() =>
      this.db.insert(products).values(toColumns(input)).returning(),
    );
    return toProduct(row);
  }

  /** Replaces every field. */
  async update(id: string, input: ProductInputData): Promise<Product> {
    const [row] = await this.write(() =>
      this.db
        .update(products)
        .set(toColumns(input))
        .where(eq(products.id, id))
        .returning(),
    );
    if (!row) throw notFound();
    return toProduct(row);
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      if (
        pgErrorCode(error) === UNIQUE_VIOLATION &&
        pgConstraint(error) === 'products_sku_key'
      ) {
        throw new ConflictException('Another product already uses this SKU');
      }
      throw error;
    }
  }
}

function notFound() {
  return new NotFoundException('Product not found');
}

function toColumns(input: ProductInputData) {
  const longDescription = cleanLongDescription(input.longDescription);
  // Cleaning adds rel="…" to links, so the stored text can be longer than
  // what was checked; the form would then refuse it on the next save.
  if (longDescription.length > LONG_DESCRIPTION_MAX_LENGTH) {
    throw new BadRequestException('The long description is too long');
  }
  return {
    sku: input.sku,
    name: input.name,
    shortDescription: input.shortDescription,
    longDescription,
    priceB2c: input.prices.b2c,
    priceB2b: input.prices.b2b,
    priceEdu: input.prices.edu,
    stock: input.stock,
    active: input.active,
  };
}

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    shortDescription: row.shortDescription,
    longDescription: row.longDescription,
    prices: { b2c: row.priceB2c, b2b: row.priceB2b, edu: row.priceEdu },
    stock: row.stock,
    active: row.active,
  };
}
