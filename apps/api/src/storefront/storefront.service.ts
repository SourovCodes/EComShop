import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  PRICES_INCLUDE_VAT,
  PRICES_PUBLIC,
  type ShopType,
  type StorefrontCategory,
  type StorefrontLanguage,
  type StorefrontManufacturer,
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
  eq,
  gt,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  manufacturers,
  productImages,
  productTranslations,
  products,
  shops,
  type ShopRow,
} from '../db/schema.js';

/**
 * What the public storefront reads: one shop's view of the catalog. Only
 * active products, and categories active all the way up; texts resolved
 * for the shop's type, in the language asked for where they are
 * translated (a translation made from older texts is still shown); that
 * type's price only where PRICES_PUBLIC says so; stock only as in stock
 * or not.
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

  /** The shop a storefront app is for, by its key in code (SHOPS). */
  async shopByKey(key: string): Promise<StorefrontShop> {
    const [row] = await this.db.select().from(shops).where(eq(shops.key, key));
    if (!row) throw shopNotFound();
    return toShop(row);
  }

  /**
   * The manufacturers with at least one active product, by name: the
   * shop's brands. Products are sold in every shop, so every shop has the
   * same ones.
   */
  async manufacturers(shopId: string): Promise<StorefrontManufacturer[]> {
    await this.shopRow(shopId);
    // The table is named in full: in a select list Drizzle writes a lone
    // table's columns without it, and "id" would be the product's.
    const productCount = sql<number>`(
      select count(*)::int from products
      where products.manufacturer_id = manufacturers.id and products.active
    )`;
    const rows = await this.db
      .select({
        id: manufacturers.id,
        name: manufacturers.name,
        logoKey: manufacturers.imageThumbnailKey,
        logoWidth: manufacturers.imageWidth,
        logoHeight: manufacturers.imageHeight,
        productCount,
      })
      .from(manufacturers)
      .where(sql`${productCount} > 0`)
      .orderBy(
        sql`${manufacturers.name} collate "natural_de"`,
        asc(manufacturers.id),
      );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      logo: this.logo(row),
      productCount: row.productCount,
    }));
  }

  /** The shop's tree, each parent before what is under it. */
  async categories(
    shopId: string,
    language: StorefrontLanguage,
  ): Promise<StorefrontCategory[]> {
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
      select v.id, v.parent_id, coalesce(t.name, v.name) as name, v.slug,
        v.image_key, v.image_thumbnail_key, v.image_width, v.image_height
      from visible v
      left join category_translations t
        on t.category_id = v.id and t.language = ${language}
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
          // Also as the catalog stores it: a visitor may know that title.
          ilike(sourceText(type, 'name'), pattern),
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
          where link.product_id = ${products.id}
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
      query.sort === 'name' || !PRICES_PUBLIC[type]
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
        .leftJoin(productTranslations, translationOf(query.lang))
        .where(where)
        .orderBy(...order)
        .limit(query.limit)
        .offset(query.offset),
      this.db
        .select({ total: count() })
        .from(products)
        .leftJoin(productTranslations, translationOf(query.lang))
        .where(where),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map((row) => this.toListItem(row)),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
  }

  /** One active product, by its SKU whatever the case. */
  async product(
    shopId: string,
    sku: string,
    language: StorefrontLanguage,
  ): Promise<StorefrontProduct> {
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
        logoKey: manufacturers.imageThumbnailKey,
        logoWidth: manufacturers.imageWidth,
        logoHeight: manufacturers.imageHeight,
      })
      .from(products)
      .leftJoin(productTranslations, translationOf(language))
      .leftJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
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
      manufacturerLogo: this.logo(row),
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
    if (!row) throw shopNotFound();
    return row;
  }

  /** A manufacturer's logo, when it has a picture. */
  private logo(row: {
    logoKey: string | null;
    logoWidth: number | null;
    logoHeight: number | null;
  }) {
    return row.logoKey && row.logoWidth && row.logoHeight
      ? {
          url: this.disk.url(row.logoKey),
          width: row.logoWidth,
          height: row.logoHeight,
        }
      : null;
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

const translatedColumns = {
  name: {
    b2c: productTranslations.nameB2c,
    b2b: productTranslations.nameB2b,
    edu: productTranslations.nameEdu,
  },
  shortDescription: {
    b2c: productTranslations.shortDescriptionB2c,
    b2b: productTranslations.shortDescriptionB2b,
    edu: productTranslations.shortDescriptionEdu,
  },
  longDescription: {
    b2c: productTranslations.longDescriptionB2c,
    b2b: productTranslations.longDescriptionB2b,
    edu: productTranslations.longDescriptionEdu,
  },
};

/**
 * The join that brings a product's texts in a language. The catalog's own
 * language has none, so nothing joins and every text is the product's.
 */
function translationOf(language: StorefrontLanguage) {
  return and(
    eq(productTranslations.productId, products.id),
    sql`${productTranslations.language} = ${language}`,
  );
}

/**
 * A text as the catalog stores it, for a shop of this type: its own
 * version, else the first filled one (B2C, B2B, Edu), as productText in
 * shared does.
 */
function sourceText(type: ShopType, field: keyof typeof textColumns) {
  const versions = textColumns[field];
  return sql<string>`coalesce(nullif(${versions[type]}, ''), nullif(${versions.b2c}, ''), nullif(${versions.b2b}, ''), ${versions.edu})`;
}

/**
 * A text as the shop shows it: the version sourceText picks, in the
 * joined translation when that same version is translated. Never another
 * version's translation: that would be a different text.
 */
function text(type: ShopType, field: keyof typeof textColumns) {
  const own = textColumns[field];
  const translated = translatedColumns[field];
  const version = (v: ShopType) =>
    sql`coalesce(nullif(${translated[v]}, ''), ${own[v]})`;
  return sql<string>`case
    when ${own[type]} <> '' then ${version(type)}
    when ${own.b2c} <> '' then ${version('b2c')}
    when ${own.b2b} <> '' then ${version('b2b')}
    else ${version('edu')}
  end`;
}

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
      where maker.id = ${products.manufacturerId}
    )`,
    thumbnailKey: sql<string | null>`(
      select image.thumbnail_key from product_images image
      where image.product_id = ${products.id}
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

function toShop(row: ShopRow): StorefrontShop {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    type: row.type,
    settings: row.settings,
    pricesShown: PRICES_PUBLIC[row.type],
    pricesIncludeVat: PRICES_INCLUDE_VAT[row.type],
  };
}

function shopNotFound() {
  return new NotFoundException('Shop not found');
}
