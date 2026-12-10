import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { KontorCategoryPreviewAnswer } from '@ecomshop/shared';
import { asc, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { categories, shops } from '../db/schema.js';
import { planKontorCategories } from './kontor-category-plan.js';
import { KontorClient } from './kontor.client.js';

/** Syncing a shop's categories from Kontor (so far: what it would change). */
@Injectable()
export class KontorCategoriesService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly kontor: KontorClient,
  ) {}

  /** Reads the shop's categories from Kontor and plans the sync. */
  async preview(shopId: string): Promise<KontorCategoryPreviewAnswer> {
    const [shop] = await this.db
      .select({ kontorShopId: shops.kontorShopId })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
    if (!shop.kontorShopId) {
      throw new ConflictException(
        'This shop has no Kontor shop ID: add it in the shop’s settings',
      );
    }
    const kontor = await this.kontor.categories(shop.kontorShopId);
    const local = await this.db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        name: categories.name,
        slug: categories.slug,
        kontorCategoryId: categories.kontorCategoryId,
        productCount: sql<number>`(
          select count(*) from product_categories link
          where link.category_id = "categories"."id"
        )`.mapWith(Number),
      })
      .from(categories)
      .where(eq(categories.shopId, shopId))
      // As the tree lists them, so removed ones show in a steady order.
      .orderBy(
        sql`${categories.parentId} nulls first`,
        asc(categories.position),
        asc(categories.id),
      );
    return {
      kontorShopId: shop.kontorShopId,
      ...planKontorCategories(kontor, local),
    };
  }
}
