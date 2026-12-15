import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  PRICES_INCLUDE_VAT,
  SOURCE_LOCALE,
  translatedProductText,
  type ContentLocale,
  type ShopType,
  type StorefrontProduct,
  type StorefrontProductPage,
  type StorefrontProductQueryData,
  type StorefrontShop,
} from '@ecomshop/shared';
import { and, asc, count, eq, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  manufacturers,
  productImages,
  productTranslations,
  products,
  shops,
} from '../db/schema.js';
import { toProductTranslation } from '../catalog/translations.service.js';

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

const translatedNameColumns = {
  b2c: productTranslations.nameB2c,
  b2b: productTranslations.nameB2b,
  edu: productTranslations.nameEdu,
};

/**
 * The shop type's title, else the first filled version (B2C, B2B, Edu), as
 * productText in shared picks it. With `translated`, for a query joined to
 * the product's translation: that one's title first, picked the same way
 * (translatedProductText in shared).
 */
function titleFor(type: ShopType, translated: boolean): SQL<string> {
  const german = sql`nullif(${nameColumns[type]}, ''), nullif(${products.nameB2c}, ''), nullif(${products.nameB2b}, ''), ${products.nameEdu}`;
  if (!translated) return sql<string>`coalesce(${german})`;
  return sql<string>`coalesce(nullif(${translatedNameColumns[type]}, ''), nullif(${productTranslations.nameB2c}, ''), nullif(${productTranslations.nameB2b}, ''), nullif(${productTranslations.nameEdu}, ''), ${german})`;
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
    const locale = query.lang === SOURCE_LOCALE ? null : query.lang;
    const title = titleFor(type, locale !== null);
    const active = eq(products.active, true);
    const select = this.db
      .select({
        id: products.id,
        sku: products.sku,
        name: title,
        price: priceColumns[type],
        stock: products.stock,
        thumbnailKey: mainThumbnailKey,
      })
      .from(products)
      .$dynamic();
    const [rows, [{ total }]] = await Promise.all([
      (locale
        ? select.leftJoin(
            productTranslations,
            and(
              eq(productTranslations.productId, products.id),
              eq(productTranslations.locale, locale),
            ),
          )
        : select
      )
        .where(active)
        // German rules in every language: titles without a translation
        // are German anyway, and for French, Italian and English the
        // order barely differs (numbers by value either way).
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

  /**
   * One active product, its texts in `lang` (German where it has no
   * translation); 404 for an inactive or unknown one.
   */
  async product(
    shopId: string,
    productId: string,
    lang: ContentLocale = SOURCE_LOCALE,
  ): Promise<StorefrontProduct> {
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
    const [translation] =
      lang === SOURCE_LOCALE
        ? []
        : await this.db
            .select()
            .from(productTranslations)
            .where(
              and(
                eq(productTranslations.productId, productId),
                eq(productTranslations.locale, lang),
              ),
            );
    const text = translatedProductText(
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
      translation && toProductTranslation(translation),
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
