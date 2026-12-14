import { ConflictException, NotFoundException } from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import { asc, eq, inArray, sql } from 'drizzle-orm';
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
const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });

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
      key: null,
      email: null,
      shippingFee: null,
      freeShippingFrom: null,
      paymentMethods: ['invoice'],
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
    service = new KontorCategoriesService(db, kontor, disk);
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
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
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

  /** The shop's tree as "name/slug@position", indented by level. */
  const tree = async (shopId: string) => {
    const rows = await db
      .select()
      .from(categories)
      .where(eq(categories.shopId, shopId))
      .orderBy(
        sql`${categories.parentId} nulls first`,
        asc(categories.position),
      );
    const lines: string[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const row of rows.filter((r) => r.parentId === parentId)) {
        lines.push(
          `${'  '.repeat(depth)}${row.name}/${row.slug}@${row.position}${row.kontorCategoryId ? ` [${row.kontorCategoryId}]` : ''}`,
        );
        walk(row.id, depth + 1);
      }
    };
    walk(null, 0);
    return lines;
  };
  /** Previews, then syncs what the preview showed, as the admin does. */
  const syncSeen = async (shopId: string) =>
    service.sync(shopId, (await service.preview(shopId)).fingerprint);
  const k = (id: string, name: string, parentId: string | null = null) => ({
    id,
    name,
    parentId,
  });

  it('adds Kontor’s tree to an empty shop, then has nothing to do', async () => {
    const shopId = await newShop(`fresh-${run}`);
    kontorAnswer = [
      k('B', 'Bären', 'A'),
      k('A', 'Tiere'),
      k('C', 'Katzen', 'A'),
      k('wc-1', 'Neu'),
    ];
    const result = await syncSeen(shopId);
    expect(result.counts).toMatchObject({ new: 4, deleted: 0 });
    expect(await tree(shopId)).toEqual([
      'Tiere/tiere@0 [A]',
      '  Bären/baeren@0 [B]',
      '  Katzen/katzen@1 [C]',
      'Neu/neu@1 [wc-1]',
    ]);
    const again = await syncSeen(shopId);
    expect(again.counts).toEqual({
      new: 0,
      renamed: 0,
      moved: 0,
      deleted: 0,
      kept: 0,
      unchanged: 4,
    });
  });

  it('renames, moves, deletes the empty and keeps the rest', async () => {
    const shopId = await newShop(`change-${run}`);
    const add = async (
      name: string,
      position: number,
      kontorCategoryId: string | null,
      parentId: string | null = null,
      image = false,
    ) => {
      const [row] = await db
        .insert(categories)
        .values({
          shopId,
          name,
          slug: name.toLowerCase(),
          position,
          parentId,
          kontorCategoryId,
          ...(image && {
            imageKey: `categories/${run}/a.png`,
            imageThumbnailKey: `categories/${run}/a-thumb.webp`,
            imageWidth: 10,
            imageHeight: 10,
          }),
        })
        .returning();
      return row;
    };
    const tiere = await add('Tiere', 0, 'A');
    const old = await add('Alt', 1, 'OLD', null, true);
    await add('Mine', 2, null);
    const full = await add('Full', 3, 'FULL');
    await add('Hund', 0, 'D', old.id);
    await add('Katze', 0, 'C', tiere.id);
    await disk.put(`categories/${run}/a.png`, Buffer.from('x'));
    const product = await productsService.create({
      sku: `KSYNC-${run}`.toUpperCase(),
      name: { b2c: 'In Full', b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: false,
      categoryIds: [full.id],
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
    });
    productIds.push(product.id);

    kontorAnswer = [
      k('A', 'Tiere & Co'),
      k('N', 'Alt'),
      k('D', 'Hunde', 'N'),
      k('C', 'Katze', 'A'),
    ];
    const result = await syncSeen(shopId);
    expect(result.counts).toEqual({
      new: 1,
      renamed: 2,
      moved: 1,
      deleted: 1,
      kept: 1,
      unchanged: 1,
    });
    expect(await tree(shopId)).toEqual([
      'Tiere & Co/tiere@0 [A]',
      '  Katze/katze@0 [C]',
      'Mine/mine@1',
      'Full/full@2 [FULL]',
      'Alt/alt@3 [N]',
      '  Hunde/hund@0 [D]',
    ]);
    expect(await disk.exists(`categories/${run}/a.png`)).toBe(false);
  });

  it('changes nothing while something blocks the sync', async () => {
    const shopId = await newShop(`blocked-${run}`);
    const [parent] = await db
      .insert(categories)
      .values({
        shopId,
        name: 'P',
        slug: 'p',
        position: 0,
        kontorCategoryId: 'P',
      })
      .returning();
    await db.insert(categories).values([
      { shopId, name: 'Same', slug: 'same', position: 0, parentId: parent.id },
      {
        shopId,
        name: 'Same',
        slug: 'same',
        position: 1,
        kontorCategoryId: 'S',
      },
    ]);
    kontorAnswer = [k('P', 'P'), k('S', 'Same', 'P'), k('X', 'Extra')];
    const before = await tree(shopId);
    await expect(syncSeen(shopId)).rejects.toThrow('same slug (same)');
    expect(await tree(shopId)).toEqual(before);
  });

  it('does nothing when Kontor changed since the preview', async () => {
    const shopId = await newShop(`stale-${run}`);
    kontorAnswer = [k('A', 'Tiere')];
    const { fingerprint } = await service.preview(shopId);
    kontorAnswer = [k('A', 'Tiere'), k('B', 'Bären')];
    await expect(service.sync(shopId, fingerprint)).rejects.toThrow(
      'changed since the preview',
    );
    expect(await tree(shopId)).toEqual([]);
  });

  it('puts moved and new categories in Kontor’s order', async () => {
    const shopId = await newShop(`order-${run}`);
    await db.insert(categories).values([
      { shopId, name: 'P', slug: 'p', position: 0, kontorCategoryId: 'P' },
      { shopId, name: 'Here', slug: 'here', position: 1 },
      { shopId, name: 'X', slug: 'x', position: 2, kontorCategoryId: 'X' },
    ]);
    kontorAnswer = [
      k('P', 'P'),
      k('X', 'X', 'P'),
      k('Y', 'Y', 'P'),
      k('Z', 'Z'),
    ];
    await syncSeen(shopId);
    expect(await tree(shopId)).toEqual([
      'P/p@0 [P]',
      '  X/x@0 [X]',
      '  Y/y@1 [Y]',
      'Here/here@1',
      'Z/z@2 [Z]',
    ]);
  });

  it('matches a Kontor id sent back in capitals', async () => {
    const shopId = await newShop(`kontor-case-${run}`);
    const id = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0';
    await db.insert(categories).values({
      id,
      shopId,
      name: 'Sent',
      slug: 'sent',
      position: 0,
      kontorCategoryId: id,
    });
    kontorAnswer = [{ id: id.toUpperCase(), parentId: null, name: 'Sent' }];
    const plan = await service.preview(shopId);
    expect(plan.categories).toEqual([
      expect.objectContaining({ categoryId: id }),
    ]);
    expect(plan.removed).toEqual([]);
    expect(plan.counts).toMatchObject({ new: 0, unchanged: 1 });
  });

  it('matches a category sent to Kontor by its own id, even unlinked', async () => {
    const shopId = await newShop(`kontor-own-${run}`);
    const [mine] = await db
      .insert(categories)
      .values({ shopId, name: 'Sent', slug: 'sent', position: 0 })
      .returning();
    // Kontor has it under this category's id (a send whose link wasn't saved).
    kontorAnswer = [
      { id: mine.id.toUpperCase(), parentId: null, name: 'Sent' },
    ];
    const plan = await service.preview(shopId);
    expect(plan.categories).toEqual([
      expect.objectContaining({ categoryId: mine.id, renamedFrom: null }),
    ]);
    expect(plan.counts).toMatchObject({ new: 0, unchanged: 1 });
  });
});
