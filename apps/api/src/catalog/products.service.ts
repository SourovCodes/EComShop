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
      .orderBy(asc(products.nameB2c));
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
  const long = {
    b2c: cleanLongDescription(input.longDescription.b2c),
    b2b: cleanLongDescription(input.longDescription.b2b),
    edu: cleanLongDescription(input.longDescription.edu),
  };
  // Cleaning adds rel="…" to links, so the stored text can be longer than
  // what was checked; the form would then refuse it on the next save.
  if (
    Object.values(long).some(
      (html) => html.length > LONG_DESCRIPTION_MAX_LENGTH,
    )
  ) {
    throw new BadRequestException('The long description is too long');
  }
  return {
    sku: input.sku,
    nameB2c: input.name.b2c,
    nameB2b: input.name.b2b,
    nameEdu: input.name.edu,
    shortDescriptionB2c: input.shortDescription.b2c,
    shortDescriptionB2b: input.shortDescription.b2b,
    shortDescriptionEdu: input.shortDescription.edu,
    longDescriptionB2c: long.b2c,
    longDescriptionB2b: long.b2b,
    longDescriptionEdu: long.edu,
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
    name: { b2c: row.nameB2c, b2b: row.nameB2b, edu: row.nameEdu },
    shortDescription: {
      b2c: row.shortDescriptionB2c,
      b2b: row.shortDescriptionB2b,
      edu: row.shortDescriptionEdu,
    },
    longDescription: {
      b2c: row.longDescriptionB2c,
      b2b: row.longDescriptionB2b,
      edu: row.longDescriptionEdu,
    },
    prices: { b2c: row.priceB2c, b2b: row.priceB2b, edu: row.priceEdu },
    stock: row.stock,
    active: row.active,
  };
}
