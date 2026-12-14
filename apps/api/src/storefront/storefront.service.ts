import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  PRICES_INCLUDE_VAT,
  PRICES_PUBLIC,
  fitQuantity,
  shippingCost,
  type CartInputData,
  type StorefrontCart,
  type StorefrontCartLine,
  type ShopType,
  type StorefrontCategory,
  type StorefrontProduct,
  type StorefrontProductListItem,
  type StorefrontProductPage,
  type StorefrontProductsQueryData,
  type StorefrontShop,
} from '@ecomshop/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { productImages, products, shops, type ShopRow } from '../db/schema.js';

/**
 * What a shop's storefront reads: one shop's view of the catalog. Only
 * active products, and categories active all the way up; texts resolved
 * for the shop's type; that type's price only where PRICES_PUBLIC says
 * so; stock only as in stock or not.
 */
@Injectable()
export class StorefrontService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly disk: StorageDisk,
  ) {}

  async shop(id: string): Promise<StorefrontShop> {
    return toShop(await this.shopRow(id));
  }

  /** The shop a storefront app is for, by its short name (shops.key). */
  async shopByKey(key: string): Promise<StorefrontShop> {
    const [row] = await this.db
      .select()
      .from(shops)
      .where(eq(shops.key, key.toLowerCase()));
    if (!row) throw new NotFoundException('Shop not found');
    return toShop(row);
  }

  /** The shop's tree, each parent before what is under it. */
  async categories(shopId: string): Promise<StorefrontCategory[]> {
    await this.shopRow(shopId);
    const { rows } = await this.db.execute<{
      id: string;
      parent_id: string | null;
      name: string;
      slug: string;
      image_key: string | null;
      image_thumbnail_key: string | null;
      image_width: number | null;
      image_height: number | null;
    }>(sql`
      with recursive visible as (
        select c.*, array[c.position] as path
        from categories c
        where c.shop_id = ${shopId} and c.parent_id is null and c.active
        union all
        select c.*, v.path || c.position
        from categories c
        join visible v on c.parent_id = v.id
        where c.active
      )
      select v.id, v.parent_id, v.name, v.slug,
        v.image_key, v.image_thumbnail_key, v.image_width, v.image_height
      from visible v
      order by v.path
    `);
    return rows.map((row) => ({
      id: row.id,
      parentId: row.parent_id,
      name: row.name,
      slug: row.slug,
      image:
        row.image_key &&
        row.image_thumbnail_key &&
        row.image_width &&
        row.image_height
          ? {
              url: this.disk.url(row.image_key),
              thumbnailUrl: this.disk.url(row.image_thumbnail_key),
              width: row.image_width,
              height: row.image_height,
            }
          : null,
    }));
  }

  /** One page of the shop's products, searched and sorted. */
  async products(
    shopId: string,
    query: StorefrontProductsQueryData,
  ): Promise<StorefrontProductPage> {
    const { type } = await this.shopRow(shopId);
    const columns = listColumns(type);
    const conditions: (SQL | undefined)[] = [eq(products.active, true)];
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(
          ilike(columns.name, pattern),
          ilike(products.sku, pattern),
          ilike(products.ean, pattern),
          ilike(products.mpn, pattern),
        ),
      );
    }
    if (query.category) {
      const branch = await this.branchIds(shopId, query.category);
      if (branch.length === 0) {
        throw new NotFoundException('Category not found');
      }
      conditions.push(
        sql`exists (
          select 1 from product_categories link
          where link.product_id = products.id
            and ${inArray(sql`link.category_id`, branch)}
        )`,
      );
    }
    if (query.inStock) conditions.push(gt(products.stock, 0));
    if (query.manufacturer) {
      conditions.push(eq(products.manufacturerId, query.manufacturer));
    }
    const where = and(...conditions);
    const byName = sql`${columns.name} collate "natural_de"`;
    const order =
      query.sort === 'newest'
        ? [desc(products.createdAt), byName, asc(products.id)]
        : query.sort === 'name' || !PRICES_PUBLIC[type]
          ? [byName, asc(products.id)]
          : [
              // Without a price last, both ways.
              sql`${priceColumn[type]} ${sql.raw(query.sort === 'price-asc' ? 'asc' : 'desc')} nulls last`,
              byName,
              asc(products.id),
            ];
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select(columns)
        .from(products)
        .where(where)
        .orderBy(...order)
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(products).where(where),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map((row) => this.toListItem(row)),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
  }

  /** One active product, by its SKU whatever the case. */
  async product(shopId: string, sku: string): Promise<StorefrontProduct> {
    const { type } = await this.shopRow(shopId);
    const [row] = await this.db
      .select({
        ...listColumns(type),
        shortDescription: text(type, 'shortDescription'),
        longDescription: text(type, 'longDescription'),
        ean: products.ean,
        mpn: products.mpn,
        minQuantity: products.minQuantity,
        quantityStep: products.quantityStep,
      })
      .from(products)
      .where(
        and(
          eq(products.active, true),
          sql`lower(${products.sku}) = lower(${sku})`,
        ),
      );
    if (!row) throw new NotFoundException('Product not found');
    const [images, links] = await Promise.all([
      this.db
        .select()
        .from(productImages)
        .where(eq(productImages.productId, row.id))
        .orderBy(asc(productImages.position), asc(productImages.id)),
      this.db.execute<{ id: string }>(sql`
        with recursive ${visibleIds(shopId)}
        select link.category_id as id
        from product_categories link
        join visible on visible.id = link.category_id
        where link.product_id = ${row.id}
        order by link.category_id
      `),
    ]);
    return {
      ...this.toListItem(row),
      shortDescription: row.shortDescription,
      longDescription: row.longDescription,
      images: images.map((image) => ({
        url: this.disk.url(image.key),
        thumbnailUrl: this.disk.url(image.thumbnailKey),
        alt: image.alt,
        width: image.width,
        height: image.height,
      })),
      ean: row.ean,
      mpn: row.mpn,
      minQuantity: row.minQuantity,
      quantityStep: row.quantityStep,
      categoryIds: links.rows.map((link) => link.id),
    };
  }

  /**
   * What a cart is right now in this shop: each asked product that is
   * still sold, with its price and a quantity that can be ordered, then
   * shipping and the total. Stores nothing.
   */
  async cart(shopId: string, input: CartInputData): Promise<StorefrontCart> {
    const shop = await this.shopRow(shopId);
    // A SKU asked twice (in any case) is one line with both quantities.
    const asked = new Map<string, { sku: string; quantity: number }>();
    for (const item of input.items) {
      const key = item.sku.toLowerCase();
      const line = asked.get(key);
      if (line) line.quantity += item.quantity;
      else asked.set(key, { ...item });
    }
    const rows = asked.size
      ? await this.db
          .select({
            ...listColumns(shop.type),
            minQuantity: products.minQuantity,
            quantityStep: products.quantityStep,
          })
          .from(products)
          .where(
            and(
              eq(products.active, true),
              inArray(sql`lower(${products.sku})`, [...asked.keys()]),
            ),
          )
      : [];
    const found = new Map(rows.map((row) => [row.sku.toLowerCase(), row]));
    const lines: StorefrontCartLine[] = [];
    const removed: string[] = [];
    for (const [key, item] of asked) {
      const row = found.get(key);
      if (!row) {
        removed.push(item.sku);
        continue;
      }
      const quantity = fitQuantity(
        item.quantity,
        row.minQuantity,
        row.quantityStep,
      );
      lines.push({
        product: this.toListItem(row),
        minQuantity: row.minQuantity,
        quantityStep: row.quantityStep,
        quantity,
        total: row.price === null ? null : row.price * quantity,
        problem:
          row.price === null ? 'noPrice' : row.inStock ? null : 'outOfStock',
      });
    }
    const subtotal = lines.reduce(
      (sum, line) => sum + (line.problem ? 0 : (line.total ?? 0)),
      0,
    );
    const shipping = subtotal > 0 ? shippingCost(shop, subtotal) : 0;
    return {
      lines,
      removed,
      subtotal,
      shipping,
      total: subtotal + shipping,
      orderable: subtotal > 0 && lines.every((line) => !line.problem),
    };
  }

  /**
   * The category and every one under it, of those the shop shows; none
   * when the shop doesn't show the category itself.
   */
  private async branchIds(shopId: string, categoryId: string) {
    const { rows } = await this.db.execute<{ id: string }>(sql`
      with recursive ${visibleIds(shopId)},
      branch as (
        select id from visible where id = ${categoryId}
        union all
        select c.id from categories c
        join branch on c.parent_id = branch.id
        where c.active
      )
      select id from branch
    `);
    return rows.map((row) => row.id);
  }

  private async shopRow(id: string): Promise<ShopRow> {
    const [row] = await this.db.select().from(shops).where(eq(shops.id, id));
    if (!row) throw new NotFoundException('Shop not found');
    return row;
  }

  private toListItem(row: ListRow): StorefrontProductListItem {
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      price: row.price,
      inStock: row.inStock,
      thumbnailUrl: row.thumbnailKey ? this.disk.url(row.thumbnailKey) : null,
      manufacturerId: row.manufacturerId,
      manufacturerName: row.manufacturerName,
    };
  }
}

function toShop(row: ShopRow): StorefrontShop {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    type: row.type,
    pricesShown: PRICES_PUBLIC[row.type],
    pricesIncludeVat: PRICES_INCLUDE_VAT[row.type],
    shippingFee: row.shippingFee,
    freeShippingFrom: row.freeShippingFrom,
  };
}

/**
 * The `visible` part of a recursive query: the ids of the shop's categories
 * that are active, like every category above them.
 */
function visibleIds(shopId: string): SQL {
  return sql`visible as (
    select c.id from categories c
    where c.shop_id = ${shopId} and c.parent_id is null and c.active
    union all
    select c.id from categories c
    join visible v on c.parent_id = v.id
    where c.active
  )`;
}

const priceColumn = {
  b2c: products.priceB2c,
  b2b: products.priceB2b,
  edu: products.priceEdu,
};

const textColumns = {
  name: { b2c: products.nameB2c, b2b: products.nameB2b, edu: products.nameEdu },
  shortDescription: {
    b2c: products.shortDescriptionB2c,
    b2b: products.shortDescriptionB2b,
    edu: products.shortDescriptionEdu,
  },
  longDescription: {
    b2c: products.longDescriptionB2c,
    b2b: products.longDescriptionB2b,
    edu: products.longDescriptionEdu,
  },
};

/**
 * A text as a shop of this type shows it: its own version, else the first
 * filled one (B2C, B2B, Edu), as productText in shared does.
 */
function text(type: ShopType, field: keyof typeof textColumns) {
  const versions = textColumns[field];
  return sql<string>`coalesce(nullif(${versions[type]}, ''), nullif(${versions.b2c}, ''), nullif(${versions.b2b}, ''), ${versions.edu})`;
}

// The subqueries name the products table in full: with one table in the
// query Drizzle writes its columns bare, and a bare "id" inside a subquery
// would be the subquery's own.
function listColumns(type: ShopType) {
  return {
    id: products.id,
    sku: products.sku,
    name: text(type, 'name'),
    // Another type's price is never read, and none where they aren't shown.
    price: PRICES_PUBLIC[type]
      ? sql<number | null>`${priceColumn[type]}`
      : sql<null>`null`,
    inStock: sql<boolean>`${gt(products.stock, 0)}`,
    manufacturerId: products.manufacturerId,
    manufacturerName: sql<string | null>`(
      select maker.name from manufacturers maker
      where maker.id = products.manufacturer_id
    )`,
    thumbnailKey: sql<string | null>`(
      select image.thumbnail_key from product_images image
      where image.product_id = products.id
      order by image.position, image.id limit 1
    )`,
  };
}

type ListRow = {
  id: string;
  sku: string;
  name: string;
  price: number | null;
  inStock: boolean;
  manufacturerId: string | null;
  manufacturerName: string | null;
  thumbnailKey: string | null;
};
