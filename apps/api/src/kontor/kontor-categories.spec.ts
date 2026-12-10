import { ConflictException, NotFoundException } from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import { inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ProductsService } from '../catalog/products.service.js';
import { ShopsService } from '../catalog/shops.service.js';
import {
  categories,
  productCategories,
  products,
  shops,
} from '../db/schema.js';
import { KontorCategoriesService } from './kontor-categories.service.js';
import type { KontorCategory, KontorClient } from './kontor.client.js';

// Needs a real PostgreSQL, like catalog.spec.ts; Kontor is a stand-in.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);

describe.skipIf(!url)('Kontor category preview (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let shopsService: ShopsService;
  let productsService: ProductsService;
  let kontorAnswer: KontorCategory[] = [];
  const asked: string[] = [];
  const shopIds: string[] = [];
  const productIds: string[] = [];
  let service: KontorCategoriesService;

  const newShop = async (kontorShopId: string | null) => {
    const shop = await shopsService.create({
      name: `Kontor test ${shopIds.length + 1}`,
      type: 'b2c',
      domain: null,
      kontorShopId,
      paymentMethods: ['invoice'],
      headerVariant: 'default',
      footerVariant: 'default',
    });
    shopIds.push(shop.id);
    return shop.id;
  };

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    shopsService = new ShopsService(db);
    productsService = new ProductsService(
      db,
      new InMemoryDisk({ publicUrl: 'https://media.test' }),
    );
    const kontor = {
      categories: async (kontorShopId: string) => {
        asked.push(kontorShopId);
        return kontorAnswer;
      },
    } as unknown as KontorClient;
    service = new KontorCategoriesService(db, kontor);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productCategories)
        .where(inArray(productCategories.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    if (shopIds.length) {
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('refuses an unknown shop and one not linked to Kontor', async () => {
    await expect(
      service.preview('00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(NotFoundException);
    const shopId = await newShop(null);
    await expect(service.preview(shopId)).rejects.toThrow(ConflictException);
    expect(asked).toEqual([]);
  });

  it('plans from the shop’s categories, their slugs and products', async () => {
    const shopId = await newShop(`kontor-${run}`);
    const [kept, gone, mine] = await db
      .insert(categories)
      .values([
        {
          shopId,
          name: 'Full',
          slug: 'full',
          position: 0,
          kontorCategoryId: 'FULL',
        },
        {
          shopId,
          name: 'Empty',
          slug: 'empty',
          position: 1,
          kontorCategoryId: 'EMPTY',
        },
        { shopId, name: 'Neu', slug: 'neu', position: 2 },
      ])
      .returning();
    const product = await productsService.create({
      sku: `KONTOR-${run}`.toUpperCase(),
      name: { b2c: 'In Full', b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: false,
      categoryIds: [kept.id],
    });
    productIds.push(product.id);
    kontorAnswer = [{ id: 'N', parentId: null, name: 'Neu' }];

    const plan = await service.preview(shopId);
    expect(asked).toEqual([`kontor-${run}`]);
    expect(plan.kontorShopId).toBe(`kontor-${run}`);
    expect(plan.categories).toEqual([
      expect.objectContaining({
        kontorId: 'N',
        categoryId: null,
        slug: 'neu-2',
      }),
    ]);
    expect(plan.removed).toEqual([
      { categoryId: kept.id, name: 'Full', kontorId: 'FULL', deletable: false },
      {
        categoryId: gone.id,
        name: 'Empty',
        kontorId: 'EMPTY',
        deletable: true,
      },
    ]);
    expect(mine.kontorCategoryId).toBeNull();
  });
});
