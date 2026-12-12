import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { productText, type WordPressPreview } from '@ecomshop/shared';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { categories, products, shops } from '../db/schema.js';
import { WooCommerceClient } from './woocommerce.client.js';
import { WordPressConnectionsService } from './wordpress-connections.service.js';
import { taxSettingMismatch } from './wordpress-product-send-plan.js';
import { planWordPressTakeover } from './wordpress-takeover-plan.js';

/**
 * How a shop's products and categories would take over its WooCommerce
 * ones. Reads WooCommerce and our tables; changes nothing on either side.
 */
@Injectable()
export class WordPressPreviewService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly connections: WordPressConnectionsService,
    private readonly woocommerce: WooCommerceClient,
  ) {}

  async preview(shopId: string): Promise<WordPressPreview> {
    // 404 for an unknown shop, 409 when it isn't connected.
    const site = await this.connections.site(shopId);
    // WooCommerce first: it takes longest, and ours is then as fresh as can be.
    const [wooProducts, wooCategories, pricesIncludeTax] = await Promise.all([
      this.woocommerce.products(site),
      this.woocommerce.categories(site),
      this.woocommerce.pricesIncludeTax(site),
    ]);
    const [shop] = await this.db
      .select({ type: shops.type })
      .from(shops)
      .where(eq(shops.id, shopId));
    const [ourProducts, ourCategories] = await Promise.all([
      this.db
        .select({
          id: products.id,
          sku: products.sku,
          nameB2c: products.nameB2c,
          nameB2b: products.nameB2b,
          nameEdu: products.nameEdu,
          active: products.active,
        })
        .from(products),
      this.db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          position: categories.position,
          name: categories.name,
        })
        .from(categories)
        .where(eq(categories.shopId, shopId)),
    ]);
    const plan = planWordPressTakeover({
      products: ourProducts.map((product) => ({
        id: product.id,
        sku: product.sku,
        name: productText(
          {
            name: {
              b2c: product.nameB2c,
              b2b: product.nameB2b,
              edu: product.nameEdu,
            },
            shortDescription: { b2c: '', b2b: '', edu: '' },
            longDescription: { b2c: '', b2b: '', edu: '' },
          },
          shop.type,
        ).name,
        active: product.active,
      })),
      categories: ourCategories,
      wooProducts: wooProducts.items,
      wooCategories: wooCategories.items,
    });
    // Offset pages shift when items change while reading: fewer than
    // WooCommerce's total means some may be missing (shown as new).
    for (const [list, name] of [
      [wooProducts, 'products'],
      [wooCategories, 'categories'],
    ] as const) {
      if (list.items.length < list.total) {
        plan.warnings.unshift(
          `WooCommerce said it has ${list.total} ${name}, but ${list.items.length} were read (changed while reading?): read again before relying on this.`,
        );
      }
    }
    const mismatch = taxSettingMismatch(shop.type, pricesIncludeTax);
    if (mismatch) plan.warnings.unshift(mismatch);
    return { ...plan, fetchedAt: new Date().toISOString() };
  }
}
