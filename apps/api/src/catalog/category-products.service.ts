import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import type {
  CategoryProductPage,
  CategoryProductsQuery,
} from '@ecomshop/shared';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  categories,
  productCategories,
  products,
  shops,
} from '../db/schema.js';
import { FOREIGN_KEY_VIOLATION, pgErrorCode } from './db-errors.js';

/**
 * The products in one category, from the category's side (its panel in
 * the admin). Each change applies at once. Products are listed by the
 * title the category's shop shows.
 */
@Injectable()
export class CategoryProductsService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly disk: StorageDisk,
  ) {}

  async list(
    shopId: string,
    categoryId: string,
    query: CategoryProductsQuery,
  ): Promise<CategoryProductPage> {
    const type = await this.shopTypeOf(shopId, categoryId);
    // The shop type's own title, else the first filled (B2C, B2B, Edu).
    const own = {
      b2c: products.nameB2c,
      b2b: products.nameB2b,
      edu: products.nameEdu,
    }[type];
    const title = sql<string>`coalesce(nullif(${own}, ''), nullif(${products.nameB2c}, ''), nullif(${products.nameB2b}, ''), ${products.nameEdu})`;
    const inCategory = eq(productCategories.categoryId, categoryId);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: products.id,
          sku: products.sku,
          name: title,
          active: products.active,
          // Names spelled out, as in the products list.
          thumbnailKey: sql<string | null>`(
            select image.thumbnail_key from product_images image
            where image.product_id = "products"."id"
            order by image.position, image.id limit 1
          )`,
        })
        .from(productCategories)
        .innerJoin(products, eq(products.id, productCategories.productId))
        .where(inCategory)
        .orderBy(sql`${title} collate "natural_de"`, asc(products.id))
        .limit(query.limit)
        .offset(query.offset),
      this.db
        .select({ total: count() })
        .from(productCategories)
        .where(inCategory),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map(({ thumbnailKey, ...row }) => ({
        ...row,
        thumbnailUrl: thumbnailKey ? this.disk.url(thumbnailKey) : null,
      })),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
  }

  /** Puts the product in the category (nothing to do if it is already). */
  async add(shopId: string, categoryId: string, productId: string) {
    await this.assertLinkEditable(shopId, categoryId, productId);
    try {
      await this.db
        .insert(productCategories)
        .values({ productId, categoryId })
        .onConflictDoNothing();
    } catch (error) {
      // An unknown product, or the category deleted just now.
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        const [product] = await this.db
          .select({ id: products.id })
          .from(products)
          .where(eq(products.id, productId));
        throw new NotFoundException(
          product ? 'Category not found' : 'Product not found',
        );
      }
      throw error;
    }
  }

  /** Takes the product out of the category (nothing to do if it isn't in). */
  async remove(shopId: string, categoryId: string, productId: string) {
    await this.assertLinkEditable(shopId, categoryId, productId);
    await this.db
      .delete(productCategories)
      .where(
        and(
          eq(productCategories.categoryId, categoryId),
          eq(productCategories.productId, productId),
        ),
      );
  }

  /**
   * 404 unless the category is in this shop; 409 for a product from
   * Kontor in one of Kontor's categories (the Kontor sync sets those).
   */
  private async assertLinkEditable(
    shopId: string,
    categoryId: string,
    productId: string,
  ) {
    const [row] = await this.db
      .select({ kontorId: categories.kontorCategoryId })
      .from(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.shopId, shopId)));
    if (!row) throw new NotFoundException('Category not found');
    if (row.kontorId === null) return;
    const [product] = await this.db
      .select({ inKontor: products.inKontor })
      .from(products)
      .where(eq(products.id, productId));
    if (product && product.inKontor !== null) {
      throw new ConflictException(
        'Kontor puts its products in Kontor’s categories: change it there',
      );
    }
  }

  /** The category's shop type; 404 unless the category is in this shop. */
  private async shopTypeOf(shopId: string, categoryId: string) {
    const [row] = await this.db
      .select({ type: shops.type })
      .from(categories)
      .innerJoin(shops, eq(shops.id, categories.shopId))
      .where(and(eq(categories.id, categoryId), eq(categories.shopId, shopId)));
    if (!row) throw new NotFoundException('Category not found');
    return row.type;
  }
}
