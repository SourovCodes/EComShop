import { BadRequestException, ConflictException } from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import { inArray, like } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import sharp from 'sharp';
import {
  listManufacturers,
  ManufacturersService,
} from '../catalog/manufacturers.service.js';
import { ProductsService } from '../catalog/products.service.js';
import { ShopsService } from '../catalog/shops.service.js';
import { StorefrontService } from '../storefront/storefront.service.js';
import { manufacturers, products, shops } from '../db/schema.js';
import { KontorManufacturersService } from './kontor-manufacturers.service.js';
import type { KontorClient, KontorManufacturer } from './kontor.client.js';

// Needs a real PostgreSQL, like catalog.spec.ts; Kontor is a stand-in.
// Manufacturers are one list for all, and this database may hold real ones
// (the local dev database): the stand-in always sends every one of those,
// so a sync never deletes them; the ones marked not in Kontor come back
// that way, so they're marked again afterwards. Everything that writes
// manufacturers is in this one file, so no other file races with it.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const kontorId = (n: number) => `test-${run}-${n}`;
const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
const key = (url: string) => url.replace('https://media.test/', '');
const picture = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#36c' } })
    .png()
    .toBuffer();

describe.skipIf(!url)('Kontor manufacturers (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let productsService: ProductsService;
  let service: KontorManufacturersService;
  let manufacturersService: ManufacturersService;
  /** The real ones already here, sent by the stand-in as they are. */
  let existing: KontorManufacturer[] = [];
  /** Real ones marked not in Kontor, to mark again afterwards. */
  let realKept: string[] = [];
  let mine: KontorManufacturer[] = [];
  const productIds: string[] = [];
  const shopIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    productsService = new ProductsService(
      db,
      new InMemoryDisk({ publicUrl: 'https://media.test' }),
    );
    // One of ours is always sent: with nothing at all from Kontor, the
    // sync deletes nothing (on purpose), which would hide what's tested.
    const anchor = { id: kontorId(0), name: 'Test Anchor' };
    const kontor = {
      manufacturers: async () => [...existing, anchor, ...mine],
    } as unknown as KontorClient;
    service = new KontorManufacturersService(db, kontor);
    manufacturersService = new ManufacturersService(db, disk);
    const real = (await listManufacturers(db)).filter(
      (m) => !m.kontorId.startsWith('test-'),
    );
    existing = real.map((m) => ({ id: m.kontorId, name: m.name }));
    realKept = real.filter((m) => !m.inKontor).map((m) => m.id);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db.delete(products).where(inArray(products.id, productIds));
    }
    if (shopIds.length) {
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await db
      .delete(manufacturers)
      .where(like(manufacturers.kontorId, `test-${run}-%`));
    if (realKept.length) {
      await db
        .update(manufacturers)
        .set({ inKontor: false })
        .where(inArray(manufacturers.id, realKept));
    }
    await pool.end();
  });

  const mineHere = async () =>
    (await listManufacturers(db)).filter((m) =>
      m.kontorId.startsWith(`test-${run}-`),
    );

  const sync = async () => {
    const preview = await service.preview();
    return { preview, result: await service.sync(preview.fingerprint) };
  };

  it('adds, keeps used, deletes unused, takes back and renames', async () => {
    mine = [
      { id: kontorId(1), name: 'Test Alpha' },
      { id: kontorId(2), name: 'Test Beta' },
    ];
    const first = await sync();
    expect(first.preview.counts).toMatchObject({ new: 3, deleted: 0 });
    const [alpha, , beta] = await mineHere(); // Alpha, Anchor, Beta
    expect([alpha.name, beta.name]).toEqual(['Test Alpha', 'Test Beta']);

    // A product with Alpha: saved, read, listed and filtered.
    const product = await productsService.create({
      sku: `MAKER-${run}`.toUpperCase(),
      name: { b2c: `Made by Alpha ${run}`, b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: false,
      categoryIds: [],
      manufacturerId: alpha.id,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
    });
    productIds.push(product.id);
    expect((await productsService.get(product.id)).manufacturerId).toBe(
      alpha.id,
    );
    const listed = await productsService.list({
      q: run,
      status: 'all',
      issue: 'none',
      sort: 'name',
      dir: 'asc',
      offset: 0,
      limit: 50,
      manufacturer: alpha.id,
    });
    expect(listed.items.map((p) => [p.id, p.manufacturerName])).toEqual([
      [product.id, 'Test Alpha'],
    ]);
    const without = await productsService.list({
      q: run,
      status: 'all',
      issue: 'none',
      sort: 'name',
      dir: 'asc',
      offset: 0,
      limit: 50,
      manufacturer: 'none',
    });
    expect(without.items).toEqual([]);

    // Kontor drops both: Alpha has a product, so it's kept; Beta goes.
    mine = [];
    const dropped = await sync();
    expect(dropped.result.counts).toMatchObject({ deleted: 1, kept: 1 });
    expect((await mineHere()).filter((m) => m.id !== beta.id)).toEqual([
      { ...alpha, inKontor: false, productCount: 1 },
      expect.objectContaining({ name: 'Test Anchor' }),
    ]);
    expect((await mineHere()).some((m) => m.id === beta.id)).toBe(false);
    expect((await service.preview()).removed).toEqual([
      expect.objectContaining({ manufacturerId: alpha.id, alreadyKept: true }),
    ]);

    // Kontor has it again, renamed.
    mine = [{ id: kontorId(1), name: 'Test Alpha 2' }];
    const back = await sync();
    expect(back.result.counts).toMatchObject({ returned: 1, renamed: 0 });
    expect((await mineHere())[0]).toEqual({
      ...alpha,
      name: 'Test Alpha 2',
      inKontor: true,
      productCount: 1,
    });
  });

  it('refuses a sync when the plan changed since the preview', async () => {
    mine = [{ id: kontorId(1), name: 'Test Alpha 2' }];
    const preview = await service.preview();
    mine = [{ id: kontorId(1), name: 'Test Alpha 3' }];
    await expect(service.sync(preview.fingerprint)).rejects.toThrow(
      ConflictException,
    );
    expect((await mineHere())[0].name).toBe('Test Alpha 2');
  });

  it('refuses a product with a manufacturer that doesn’t exist', async () => {
    await expect(
      productsService.create({
        sku: `MAKER-GONE-${run}`.toUpperCase(),
        name: { b2c: 'No maker', b2b: '', edu: '' },
        shortDescription: { b2c: '', b2b: '', edu: '' },
        longDescription: { b2c: '', b2b: '', edu: '' },
        prices: { b2c: null, b2b: null, edu: null },
        stock: 0,
        active: false,
        categoryIds: [],
        manufacturerId: '00000000-0000-4000-8000-000000000000',
        ean: '',
        mpn: '',
        minQuantity: null,
        quantityStep: null,
      }),
    ).rejects.toThrow(BadRequestException);
  });
  it('sets, replaces and removes a picture; a sync keeps one with a picture', async () => {
    mine = [{ id: kontorId(5), name: 'Test Pictured' }];
    await sync();
    const [made] = (await mineHere()).filter((m) => m.kontorId === kontorId(5));
    expect((await manufacturersService.get(made.id)).image).toBeNull();

    const first = await manufacturersService.setImage(
      made.id,
      await picture(300, 200),
    );
    expect(first.image).toMatchObject({ width: 300, height: 200 });
    expect(key(first.image!.url)).toMatch(
      new RegExp(`^manufacturers/${made.id}/[0-9a-f-]+\\.png$`),
    );
    const firstKeys = [first.image!.url, first.image!.thumbnailUrl].map(key);
    for (const each of firstKeys) expect(await disk.exists(each)).toBe(true);
    expect(
      (await manufacturersService.list()).find((m) => m.id === made.id)?.image,
    ).toEqual(first.image);

    const second = await manufacturersService.setImage(
      made.id,
      await picture(100, 100),
    );
    expect(second.image).toMatchObject({ width: 100, height: 100 });
    for (const each of firstKeys) expect(await disk.exists(each)).toBe(false);

    await manufacturersService.removeImage(made.id);
    expect((await manufacturersService.get(made.id)).image).toBeNull();
    expect(await disk.exists(key(second.image!.url))).toBe(false);

    // Kontor drops it (no products), but it has a picture: kept, marked.
    const third = await manufacturersService.setImage(
      made.id,
      await picture(50, 50),
    );
    mine = [];
    const dropped = await sync();
    expect(dropped.preview.removed).toContainEqual(
      expect.objectContaining({
        manufacturerId: made.id,
        productCount: 0,
        hasImage: true,
        deletable: false,
      }),
    );
    const kept = await manufacturersService.get(made.id);
    expect(kept).toMatchObject({ inKontor: false, image: third.image });
    for (const each of [third.image!.url, third.image!.thumbnailUrl]) {
      expect(await disk.exists(key(each))).toBe(true);
    }

    // Without its picture, the next sync deletes it.
    await manufacturersService.removeImage(made.id);
    await sync();
    expect((await mineHere()).some((m) => m.id === made.id)).toBe(false);
  });

  it('shows its logo on the storefront’s product page', async () => {
    mine = [{ id: kontorId(6), name: 'Test Logo Maker' }];
    await sync();
    const [maker] = (await mineHere()).filter(
      (m) => m.kontorId === kontorId(6),
    );
    const shop = await new ShopsService(db).create({
      name: `Logo test ${run}`,
      type: 'b2c',
      domain: null,
      kontorShopId: null,
      paymentMethods: ['invoice'],
      headerVariant: 'wide',
      footerVariant: 'default',
    });
    shopIds.push(shop.id);
    const product = await productsService.create({
      sku: `LOGO-${run}`.toUpperCase(),
      name: { b2c: `With logo ${run}`, b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: true,
      categoryIds: [],
      manufacturerId: maker.id,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
    });
    productIds.push(product.id);
    const storefront = new StorefrontService(db, disk);
    const page = () => storefront.product(shop.id, product.sku, 'de');

    expect(await page()).toMatchObject({
      manufacturerName: 'Test Logo Maker',
      manufacturerLogo: null,
    });
    const set = await manufacturersService.setImage(
      maker.id,
      await picture(400, 100),
    );
    expect((await page()).manufacturerLogo).toEqual({
      url: set.image!.thumbnailUrl,
      width: 400,
      height: 100,
    });
  });
});
