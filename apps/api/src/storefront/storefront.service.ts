import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  PRICES_INCLUDE_VAT,
  productText,
  type ShopType,
  type StorefrontProduct,
  type StorefrontProductPage,
  type StorefrontProductQueryData,
  type StorefrontShop,
} from '@ecomshop/shared';
import { and, asc, count, eq, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { manufacturers, productImages, products, shops } from '../db/schema.js';

const nameColumns = {
  b2c: products.nameB2c,
  b2b: products.nameB2b,
  edu: products.nameEdu,
};
const priceColumns = {
  b2c: products.priceB2c,
  b2b: products.priceB2b,
  edu: products.priceEdu,
};

/**
 * The shop type's title, else the first filled version (B2C, B2B, Edu), as
 * productText in shared picks it.
 */
function titleFor(type: ShopType): SQL<string> {
  return sql<string>`coalesce(nullif(${nameColumns[type]}, ''), nullif(${products.nameB2c}, ''), nullif(${products.nameB2b}, ''), ${products.nameEdu})`;
}

/**
 * The main image's thumbnail key (position 0), or null. Written out in
 * full: in a one-table select Drizzle leaves columns unqualified, so
 * `${products.id}` here would mean product_images.id.
 */
const mainThumbnailKey = sql<string | null>`(
  select pi.thumbnail_key from product_images pi
  where pi.product_id = "products"."id"
  order by pi.position limit 1
)`;

/** What the shops' storefronts may read: public, read-only, active products only. */
@Injectable()
export class StorefrontService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly disk: StorageDisk,
  ) {}

  async shop(shopId: string): Promise<StorefrontShop> {
    const [row] = await this.db
      .select({ id: shops.id, name: shops.name, type: shops.type })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!row) throw new NotFoundException('Shop not found');
    return { ...row, pricesIncludeVat: PRICES_INCLUDE_VAT[row.type] };
  }

  /** The shop's active products by title, a page at a time. */
  async products(
    shopId: string,
    query: StorefrontProductQueryData,
  ): Promise<StorefrontProductPage> {
    const { type } = await this.shop(shopId);
    const title = titleFor(type);
    const active = eq(products.active, true);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: products.id,
          sku: products.sku,
          name: title,
          price: priceColumns[type],
          stock: products.stock,
          thumbnailKey: mainThumbnailKey,
        })
        .from(products)
        .where(active)
        .orderBy(sql`${title} collate "natural_de"`, asc(products.id))
        .limit(query.limit)
        .offset(query.offset),
      this.db.select({ total: count() }).from(products).where(active),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map(({ stock, thumbnailKey, ...row }) => ({
        ...row,
        inStock: stock > 0,
        thumbnailUrl: thumbnailKey ? this.disk.url(thumbnailKey) : null,
      })),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
  }

  /** One active product; 404 for an inactive or unknown one. */
  async product(shopId: string, productId: string): Promise<StorefrontProduct> {
    const { type } = await this.shop(shopId);
    const [row] = await this.db
      .select({ product: products, manufacturerName: manufacturers.name })
      .from(products)
      .leftJoin(manufacturers, eq(manufacturers.id, products.manufacturerId))
      .where(and(eq(products.id, productId), eq(products.active, true)));
    if (!row) throw new NotFoundException('Product not found');
    const { product } = row;
    const images = await this.db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(asc(productImages.position));
    const text = productText(
      {
        name: {
          b2c: product.nameB2c,
          b2b: product.nameB2b,
          edu: product.nameEdu,
        },
        shortDescription: {
          b2c: product.shortDescriptionB2c,
          b2b: product.shortDescriptionB2b,
          edu: product.shortDescriptionEdu,
        },
        longDescription: {
          b2c: product.longDescriptionB2c,
          b2b: product.longDescriptionB2b,
          edu: product.longDescriptionEdu,
        },
      },
      type,
    );
    const prices = {
      b2c: product.priceB2c,
      b2b: product.priceB2b,
      edu: product.priceEdu,
    };
    return {
      id: product.id,
      sku: product.sku,
      ...text,
      price: prices[type],
      inStock: product.stock > 0,
      manufacturerName: row.manufacturerName,
      images: images.map((image) => ({
        url: this.disk.url(image.key),
        thumbnailUrl: this.disk.url(image.thumbnailKey),
        width: image.width,
        height: image.height,
        alt: image.alt,
      })),
    };
  }
}
