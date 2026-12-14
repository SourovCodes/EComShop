import { BadGatewayException } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { AdminUser } from '../auth/auth.types.js';
import { ShopsService } from '../catalog/shops.service.js';
import { categories, kontorCategoryBackups, shops } from '../db/schema.js';
import { KontorCategorySendService } from './kontor-category-send.service.js';
import {
  type KontorCategoryAsSent,
  type KontorCategoryWrite,
  type KontorClient,
  decodeEntities,
} from './kontor.client.js';

// Needs a real PostgreSQL, like catalog.spec.ts; Kontor is a stand-in that
// keeps one tree and takes whatever is sent.
const url = process.env.DATABASE_URL;
const boss: AdminUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'boss@test.ch',
  name: '',
  role: 'admin',
  shopIds: [],
};

describe.skipIf(!url)('Sending categories to Kontor (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let shopsService: ShopsService;
  let service: KontorCategorySendService;
  const shopIds: string[] = [];

  let live = true;
  let refuse = false;
  let kontorTree: KontorCategoryAsSent[] = [];
  const writes: KontorCategoryWrite[][] = [];

  const newShop = async (kontorShopId: string) => {
    const shop = await shopsService.create({
      name: `Kontor send test ${shopIds.length + 1}`,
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

  const addCategory = async (
    shopId: string,
    name: string,
    parentId: string | null = null,
    kontorCategoryId: string | null = null,
  ) => {
    const [row] = await db
      .insert(categories)
      .values({
        shopId,
        parentId,
        name,
        slug: name.toLowerCase().replace(/\W+/g, '-'),
        position: 0,
        kontorCategoryId,
      })
      .returning({ id: categories.id });
    return row.id;
  };

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    shopsService = new ShopsService(db);
    const kontor = {
      canWrite: () => live,
      categoriesAsSent: async () => kontorTree,
      categories: async () =>
        kontorTree.map(({ id, parentId, name }) => ({ id, parentId, name })),
      replaceCategories: async (_shop: string, tree: KontorCategoryWrite[]) => {
        if (refuse) throw new BadGatewayException('Kontor answered: no');
        writes.push(tree);
        kontorTree = tree.map((row) => ({
          id: row.katid,
          parentId: row.katidparent || null,
          name: decodeEntities(row.katname),
          sent: {
            id: row.katid,
            parentId: row.katidparent,
            name: row.katname,
          },
        }));
      },
    } as unknown as KontorClient;
    service = new KontorCategorySendService(db, kontor);
  });

  beforeEach(() => {
    live = true;
    refuse = false;
    writes.length = 0;
  });

  afterAll(async () => {
    if (shopIds.length) {
      await db
        .delete(kontorCategoryBackups)
        .where(inArray(kontorCategoryBackups.shopId, shopIds));
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('replaces Kontor’s tree, links new categories and keeps a backup', async () => {
    const shopId = await newShop('send-1');
    const toys = await addCategory(shopId, 'Toys & Games', null, 'K1');
    const fresh = await addCategory(shopId, 'Fresh', toys);
    kontorTree = [
      {
        id: 'K1',
        parentId: null,
        name: 'Toys & Games',
        sent: { id: 'K1', parentId: '', name: 'Toys &amp; Games' },
      },
      {
        id: 'K9',
        parentId: null,
        name: 'Gone',
        sent: { id: 'K9', parentId: '', name: 'Gone' },
      },
    ];

    const preview = await service.preview(shopId, boss);
    expect(preview.canSend).toBe(true);
    expect(preview.counts).toMatchObject({ new: 1, deleted: 1, unchanged: 1 });

    const result = await service.send(shopId, preview.fingerprint, boss);
    expect(result.mismatches).toEqual([]);
    expect(writes).toEqual([
      [
        { katid: 'K1', katidparent: '', katname: 'Toys &amp; Games' },
        { katid: fresh, katidparent: 'K1', katname: 'Fresh' },
      ],
    ]);
    const [linked] = await db
      .select({ kontorCategoryId: categories.kontorCategoryId })
      .from(categories)
      .where(eq(categories.id, fresh));
    expect(linked.kontorCategoryId).toBe(fresh);
    const backups = await db
      .select()
      .from(kontorCategoryBackups)
      .where(eq(kontorCategoryBackups.shopId, shopId));
    expect(backups).toHaveLength(1);
    expect(backups[0].categories).toEqual([
      { Katid: 'K1', Katidparent: '', Katname: 'Toys &amp; Games' },
      { Katid: 'K9', Katidparent: '', Katname: 'Gone' },
    ]);

    // Sent again: nothing changes, so Kontor isn't called.
    const again = await service.preview(shopId, boss);
    expect(again.counts).toMatchObject({ new: 0, deleted: 0, unchanged: 2 });
    await service.send(shopId, again.fingerprint, boss);
    expect(writes).toHaveLength(1);
  });

  it('refuses outside production without reading anything', async () => {
    const shopId = await newShop('send-2');
    await addCategory(shopId, 'A');
    kontorTree = [];
    live = false;
    const preview = await service.preview(shopId, boss);
    expect(preview.canSend).toBe(false);
    await expect(
      service.send(shopId, preview.fingerprint, boss),
    ).rejects.toMatchObject({ status: 403 });
    expect(writes).toEqual([]);
  });

  it('refuses when the tree changed since the preview, saving no backup', async () => {
    const shopId = await newShop('send-3');
    await addCategory(shopId, 'A');
    kontorTree = [];
    const preview = await service.preview(shopId, boss);
    await addCategory(shopId, 'B');
    await expect(
      service.send(shopId, preview.fingerprint, boss),
    ).rejects.toMatchObject({ status: 409 });
    expect(writes).toEqual([]);
    expect(
      await db
        .select()
        .from(kontorCategoryBackups)
        .where(eq(kontorCategoryBackups.shopId, shopId)),
    ).toEqual([]);
  });

  it('answers 404 for an unknown shop, even where it may not write', async () => {
    live = false;
    await expect(
      service.send('00000000-0000-4000-8000-000000000000', 'x', boss),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('changes nothing here when Kontor refuses', async () => {
    const shopId = await newShop('send-4');
    const id = await addCategory(shopId, 'A');
    kontorTree = [];
    const preview = await service.preview(shopId, boss);
    refuse = true;
    await expect(
      service.send(shopId, preview.fingerprint, boss),
    ).rejects.toThrow('Kontor answered: no');
    const [row] = await db
      .select({ kontorCategoryId: categories.kontorCategoryId })
      .from(categories)
      .where(eq(categories.id, id));
    expect(row.kontorCategoryId).toBeNull();
  });

  it('never sends a shop with no categories', async () => {
    const shopId = await newShop('send-5');
    kontorTree = [
      {
        id: 'K1',
        parentId: null,
        name: 'A',
        sent: { id: 'K1', parentId: '', name: 'A' },
      },
    ];
    const preview = await service.preview(shopId, boss);
    expect(preview.blockers).toHaveLength(1);
    await expect(
      service.send(shopId, preview.fingerprint, boss),
    ).rejects.toMatchObject({ status: 409 });
    expect(writes).toEqual([]);
  });

  it('lets a shop manager send only when they manage every shop on it', async () => {
    const mine = await newShop('send-7');
    const theirs = await newShop('Send-7');
    await addCategory(mine, 'A');
    kontorTree = [];
    const manager: AdminUser = {
      id: '00000000-0000-4000-8000-000000000002',
      email: 'm@test.ch',
      name: '',
      role: 'shop_manager',
      shopIds: [mine],
    };
    const preview = await service.preview(mine, manager);
    // The other shop isn't named, and blocks the send.
    expect(preview.warnings).toEqual([]);
    expect(preview.blockers).toEqual([
      expect.stringContaining('Another shop you don’t manage'),
    ]);
    await expect(
      service.send(mine, preview.fingerprint, manager),
    ).rejects.toMatchObject({ status: 403 });
    expect(writes).toEqual([]);

    const both = { ...manager, shopIds: [mine, theirs] };
    const allowed = await service.preview(mine, both);
    expect(allowed.blockers).toEqual([]);
    expect(allowed.warnings).toEqual([
      expect.stringContaining('uses the same Kontor shop'),
    ]);
    await service.send(mine, allowed.fingerprint, both);
    expect(writes).toHaveLength(1);
  });

  it('warns about other shops on the same Kontor shop', async () => {
    const shopId = await newShop('send-6');
    await newShop('SEND-6');
    await addCategory(shopId, 'A');
    kontorTree = [];
    const preview = await service.preview(shopId, boss);
    expect(preview.warnings).toEqual([
      expect.stringContaining('uses the same Kontor shop'),
    ]);
  });
});
