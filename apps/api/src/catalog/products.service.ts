import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  LONG_DESCRIPTION_MAX_LENGTH,
  LOW_STOCK,
  SHORT_DESCRIPTION_MAX_LENGTH,
  type Product,
  type ProductInputData,
  type ProductListItem,
  type ProductListQueryData,
  type ProductPage,
  type ProductStats,
} from '@ecomshop/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  gt,
  isNotNull,
  isNull,
  notInArray,
  lte,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  categories,
  manufacturers,
  productCategories,
  products,
  type ProductRow,
} from '../db/schema.js';
import {
  FOREIGN_KEY_VIOLATION,
  pgConstraint,
  pgErrorCode,
  UNIQUE_VIOLATION,
} from './db-errors.js';
import { cleanDescription } from './description.js';

@Injectable()
export class ProductsService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly disk: StorageDisk,
  ) {}

  /** One page of the products list, searched, filtered and sorted. */
  async list(query: ProductListQueryData): Promise<ProductPage> {
    const where = listFilter(query);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select(listColumns)
        .from(products)
        .where(where)
        .orderBy(...listOrder(query))
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(products).where(where),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map((row) => ({
        ...toListItem(row),
        thumbnailUrl: row.thumbnailKey ? this.disk.url(row.thumbnailKey) : null,
      })),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
  }

  /** Counts over every product, for the dashboard. */
  async stats(): Promise<ProductStats> {
    const [row] = await this.db
      .select({
        total: count(),
        active: countWhere(eq(products.active, true)),
        noPrice: countWhere(missingPrice),
        lowStock: countWhere(lowStock),
        outOfStock: countWhere(lte(products.stock, 0)),
        ready: countWhere(
          and(
            sellable,
            isNotNull(products.priceB2c),
            isNotNull(products.priceB2b),
            isNotNull(products.priceEdu),
          ),
        ),
        activeOutOfStock: countWhere(
          and(eq(products.active, true), lte(products.stock, 0)),
        ),
        forSaleB2c: countWhere(and(sellable, isNotNull(products.priceB2c))),
        forSaleB2b: countWhere(and(sellable, isNotNull(products.priceB2b))),
        forSaleEdu: countWhere(and(sellable, isNotNull(products.priceEdu))),
      })
      .from(products);
    const { forSaleB2c, forSaleB2b, forSaleEdu, ...rest } = row;
    return {
      ...rest,
      forSale: { b2c: forSaleB2c, b2b: forSaleB2b, edu: forSaleEdu },
    };
  }

  async get(id: string): Promise<Product> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(eq(products.id, id));
    if (!row) throw notFound();
    return toProduct(row, await this.categoryIds(this.db, id));
  }

  /** Creates it, in its categories. */
  async create(input: ProductInputData): Promise<Product> {
    const columns = toColumns(input);
    const [row] = await this.write(() =>
      this.db.transaction(async (tx) => {
        await this.checkManufacturer(tx, input.manufacturerId);
        const inserted = await tx.insert(products).values(columns).returning();
        await this.setCategories(tx, inserted[0].id, input.categoryIds);
        return inserted;
      }),
    );
    return toProduct(row, input.categoryIds.toSorted());
  }

  /**
   * Replaces every field, its categories too. Not for a product from
   * Kontor (409): Kontor owns it; see setLocalCategories.
   */
  async update(id: string, input: ProductInputData): Promise<Product> {
    const columns = toColumns(input);
    const [row] = await this.write(() =>
      this.db.transaction(async (tx) => {
        await assertNotFromKontor(tx, id);
        await this.checkManufacturer(tx, input.manufacturerId);
        const updated = await tx
          .update(products)
          .set(columns)
          .where(eq(products.id, id))
          .returning();
        if (updated[0]) await this.setCategories(tx, id, input.categoryIds);
        return updated;
      }),
    );
    if (!row) throw notFound();
    return toProduct(row, input.categoryIds.toSorted());
  }

  /**
   * For a product from Kontor: makes its links to categories made here
   * (without a Kontor id) exactly those in `ids`. Kontor's categories in
   * `ids` are ignored: the sync sets those links, so they stay as they are.
   */
  async setLocalCategories(id: string, given: string[]): Promise<Product> {
    await this.write(() =>
      this.db.transaction(async (tx) => {
        const [product] = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.id, id))
          .for('update');
        if (!product) throw notFound();
        let ids: string[] = [];
        if (given.length > 0) {
          const found = await tx
            .select({
              id: categories.id,
              kontorId: categories.kontorCategoryId,
            })
            .from(categories)
            .where(inArray(categories.id, given));
          if (found.length !== given.length) throw categoriesGone();
          ids = found
            .filter((category) => category.kontorId === null)
            .map((category) => category.id);
        }
        const local = tx
          .select({ id: categories.id })
          .from(categories)
          .where(isNull(categories.kontorCategoryId));
        await tx
          .delete(productCategories)
          .where(
            and(
              eq(productCategories.productId, id),
              inArray(productCategories.categoryId, local),
              ids.length > 0
                ? notInArray(productCategories.categoryId, ids)
                : undefined,
            ),
          );
        if (ids.length > 0) {
          await tx
            .insert(productCategories)
            .values(ids.map((categoryId) => ({ productId: id, categoryId })))
            .onConflictDoNothing();
        }
      }),
    );
    return this.get(id);
  }

  /**
   * Sets the product's links to the categories its caller may change,
   * leaving every other link as it is: with `shopIds` (a shop manager),
   * only categories of those shops; for a product from Kontor, only
   * categories made here (Kontor sets the rest). Ids in `given` outside
   * that are ignored; an unknown one is a 400.
   */
  async setCategoriesWithin(
    id: string,
    given: string[],
    shopIds: string[] | null,
  ): Promise<Product> {
    await this.write(() =>
      this.db.transaction(async (tx) => {
        const [product] = await tx
          .select({ inKontor: products.inKontor })
          .from(products)
          .where(eq(products.id, id))
          .for('update');
        if (!product) throw notFound();
        const changeable = and(
          shopIds === null
            ? undefined
            : shopIds.length > 0
              ? inArray(categories.shopId, shopIds)
              : sql`false`,
          product.inKontor !== null
            ? isNull(categories.kontorCategoryId)
            : undefined,
        );
        let ids: string[] = [];
        if (given.length > 0) {
          const found = await tx
            .select({ id: categories.id })
            .from(categories)
            .where(inArray(categories.id, given));
          if (found.length !== given.length) throw categoriesGone();
          ids = (
            await tx
              .select({ id: categories.id })
              .from(categories)
              .where(and(inArray(categories.id, given), changeable))
          ).map((row) => row.id);
        }
        const mine = tx
          .select({ id: categories.id })
          .from(categories)
          .where(changeable);
        await tx
          .delete(productCategories)
          .where(
            and(
              eq(productCategories.productId, id),
              inArray(productCategories.categoryId, mine),
              ids.length > 0
                ? notInArray(productCategories.categoryId, ids)
                : undefined,
            ),
          );
        if (ids.length > 0) {
          await tx
            .insert(productCategories)
            .values(ids.map((categoryId) => ({ productId: id, categoryId })))
            .onConflictDoNothing();
        }
      }),
    );
    return this.get(id);
  }

  private async categoryIds(db: Db | Tx, productId: string) {
    const rows = await db
      .select({ id: productCategories.categoryId })
      .from(productCategories)
      .where(eq(productCategories.productId, productId))
      .orderBy(asc(productCategories.categoryId));
    return rows.map((row) => row.id);
  }

  /** Makes the product's categories exactly `ids` (each must exist). */
  private async setCategories(tx: Tx, productId: string, ids: string[]) {
    if (ids.length > 0) {
      const found = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(inArray(categories.id, ids));
      if (found.length !== ids.length) throw categoriesGone();
    }
    await tx
      .delete(productCategories)
      .where(
        and(
          eq(productCategories.productId, productId),
          ids.length > 0
            ? notInArray(productCategories.categoryId, ids)
            : undefined,
        ),
      );
    if (ids.length > 0) {
      await tx
        .insert(productCategories)
        .values(ids.map((categoryId) => ({ productId, categoryId })))
        .onConflictDoNothing();
    }
  }

  /** A manufacturer must exist (400 otherwise, e.g. deleted by a sync). */
  private async checkManufacturer(tx: Tx, id: string | null) {
    if (!id) return;
    const [found] = await tx
      .select({ id: manufacturers.id })
      .from(manufacturers)
      .where(eq(manufacturers.id, id));
    if (!found) throw manufacturerGone();
  }

  private async write<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      if (
        pgErrorCode(error) === UNIQUE_VIOLATION &&
        pgConstraint(error) === 'products_sku_lower_key'
      ) {
        throw new ConflictException('Another product already uses this SKU');
      }
      // A category or the manufacturer deleted between the check and the
      // write.
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        throw pgConstraint(error) === MANUFACTURER_FK
          ? manufacturerGone()
          : categoriesGone();
      }
      throw error;
    }
  }
}

/** The title the list shows: B2C, else B2B, else Edu. */
const title = sql`coalesce(nullif(${products.nameB2c}, ''), nullif(${products.nameB2b}, ''), ${products.nameEdu})`;

/** Numbers by value ("2 …" before "10 …"), Ä with A (migration 0008). */
const titleOrder = sql`${title} collate "natural_de"`;

const missingPrice = or(
  isNull(products.priceB2c),
  isNull(products.priceB2b),
  isNull(products.priceEdu),
);
function countWhere(condition: SQL | undefined) {
  return sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
}

const lowStock = sql`${products.stock} between 1 and ${LOW_STOCK}`;

/** Active and in stock: sold wherever it has a price. */
const sellable = and(eq(products.active, true), gt(products.stock, 0));

/** Everything but the descriptions, which can be long. */
const listColumns = {
  id: products.id,
  sku: products.sku,
  nameB2c: products.nameB2c,
  nameB2b: products.nameB2b,
  nameEdu: products.nameEdu,
  priceB2c: products.priceB2c,
  priceB2b: products.priceB2b,
  priceEdu: products.priceEdu,
  stock: products.stock,
  active: products.active,
  manufacturerId: products.manufacturerId,
  inKontor: products.inKontor,
  // Spelled out for the same reason as the thumbnail below.
  manufacturerName: sql<string | null>`(
    select maker.name from manufacturers maker
    where maker.id = "products"."manufacturer_id"
  )`,
  /** The main (first) image's thumbnail. */
  // Names spelled out: inside a one-table select Drizzle leaves column
  // names unqualified, so products.id would read as the image's own id.
  thumbnailKey: sql<string | null>`(
    select image.thumbnail_key from product_images image
    where image.product_id = "products"."id"
    order by image.position, image.id limit 1
  )`,
};

function listFilter(query: ProductListQueryData): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  if (query.q) {
    // Any title version or the SKU contains the text, ignoring case.
    const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(
      or(
        ilike(products.nameB2c, pattern),
        ilike(products.nameB2b, pattern),
        ilike(products.nameEdu, pattern),
        ilike(products.sku, pattern),
        ilike(products.ean, pattern),
        ilike(products.mpn, pattern),
      ),
    );
  }
  if (query.status !== 'all') {
    conditions.push(eq(products.active, query.status === 'active'));
  }
  if (query.issue === 'no-price') conditions.push(missingPrice);
  if (query.issue === 'low-stock') conditions.push(lowStock);
  if (query.issue === 'out-of-stock') conditions.push(lte(products.stock, 0));
  if (query.manufacturer === 'none') {
    conditions.push(isNull(products.manufacturerId));
  } else if (query.manufacturer) {
    conditions.push(eq(products.manufacturerId, query.manufacturer));
  }
  return and(...conditions);
}

function listOrder(query: ProductListQueryData): SQL[] {
  const by = (column: SQL | AnyColumn) =>
    query.dir === 'asc' ? asc(column) : desc(column);
  const price = {
    b2c: products.priceB2c,
    b2b: products.priceB2b,
    edu: products.priceEdu,
  };
  const first =
    query.sort === 'name'
      ? by(titleOrder)
      : query.sort === 'sku'
        ? by(sql`${products.sku} collate "natural_de"`)
        : query.sort === 'stock'
          ? by(products.stock)
          : // Unset prices last, in both directions.
            sql`${price[query.sort]} ${sql.raw(query.dir)} nulls last`;
  // Ties keep a fixed order, so pages neither repeat nor skip a product.
  return [first, asc(products.id)];
}

function toListItem(row: ListRow): Omit<ProductListItem, 'thumbnailUrl'> {
  return {
    id: row.id,
    sku: row.sku,
    name: { b2c: row.nameB2c, b2b: row.nameB2b, edu: row.nameEdu },
    prices: { b2c: row.priceB2c, b2b: row.priceB2b, edu: row.priceEdu },
    stock: row.stock,
    active: row.active,
    manufacturerId: row.manufacturerId,
    manufacturerName: row.manufacturerName,
    inKontor: row.inKontor,
  };
}

type ListRow = Pick<
  ProductRow,
  Exclude<keyof typeof listColumns, 'thumbnailKey' | 'manufacturerName'>
> & { manufacturerName: string | null };

/**
 * Refuses (409) to edit a product from Kontor; locks the row otherwise.
 * 404 when there is none.
 */
export async function assertNotFromKontor(tx: Tx, productId: string) {
  const [row] = await tx
    .select({ inKontor: products.inKontor })
    .from(products)
    .where(eq(products.id, productId))
    .for('update');
  if (!row) throw notFound();
  if (row.inKontor !== null) throw fromKontor();
}

/** The answer to changing what Kontor owns. */
export function fromKontor() {
  return new ConflictException(
    'This product comes from Kontor: change it there',
  );
}

function notFound() {
  return new NotFoundException('Product not found');
}

/** The products → manufacturers foreign key (migration 0016). */
const MANUFACTURER_FK = 'products_manufacturer_id_manufacturers_id_fk';

function manufacturerGone() {
  return new BadRequestException(
    'Its manufacturer no longer exists: reload and pick another',
  );
}

function categoriesGone() {
  return new BadRequestException(
    'One of its categories no longer exists: reload and try again',
  );
}

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

function toColumns(input: ProductInputData) {
  const short = cleanVersions(input.shortDescription);
  const long = cleanVersions(input.longDescription);
  // Cleaning adds rel="…" to links, so the stored HTML can be longer than
  // what was checked; the form would then refuse it on the next save.
  if (tooLong(short, SHORT_DESCRIPTION_MAX_LENGTH)) {
    throw new BadRequestException('The short description is too long');
  }
  if (tooLong(long, LONG_DESCRIPTION_MAX_LENGTH)) {
    throw new BadRequestException('The long description is too long');
  }
  return {
    sku: input.sku,
    nameB2c: input.name.b2c,
    nameB2b: input.name.b2b,
    nameEdu: input.name.edu,
    shortDescriptionB2c: short.b2c,
    shortDescriptionB2b: short.b2b,
    shortDescriptionEdu: short.edu,
    longDescriptionB2c: long.b2c,
    longDescriptionB2b: long.b2b,
    longDescriptionEdu: long.edu,
    priceB2c: input.prices.b2c,
    priceB2b: input.prices.b2b,
    priceEdu: input.prices.edu,
    stock: input.stock,
    active: input.active,
    manufacturerId: input.manufacturerId,
    ean: input.ean,
    mpn: input.mpn,
    minQuantity: input.minQuantity,
    quantityStep: input.quantityStep,
  };
}

export type Versions = ProductInputData['longDescription'];

export function cleanVersions(versions: Versions): Versions {
  return {
    b2c: cleanDescription(versions.b2c),
    b2b: cleanDescription(versions.b2b),
    edu: cleanDescription(versions.edu),
  };
}

export function tooLong(versions: Versions, max: number): boolean {
  return Object.values(versions).some((html) => html.length > max);
}

function toProduct(row: ProductRow, categoryIds: string[]): Product {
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
    categoryIds,
    manufacturerId: row.manufacturerId,
    ean: row.ean,
    mpn: row.mpn,
    minQuantity: row.minQuantity,
    quantityStep: row.quantityStep,
    inKontor: row.inKontor,
    kontorUpdatedAt: row.kontorUpdatedAt,
  };
}
