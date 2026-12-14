import { ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { InMemoryDisk } from '@nestjs/storage';
import { and, eq, inArray, isNotNull, like, not, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import sharp from 'sharp';
import { ProductImagesService } from '../catalog/product-images.service.js';
import { ProductsService } from '../catalog/products.service.js';
import { ShopsService } from '../catalog/shops.service.js';
import {
  categories,
  kontorSyncRuns,
  productCategories,
  productImages,
  products,
  shops,
} from '../db/schema.js';
import type { KontorManufacturersService } from './kontor-manufacturers.service.js';
import {
  DOWNLOADS_AT_ONCE,
  KontorProductSyncService,
  SERVER_DOWN_AFTER,
} from './kontor-product-sync.service.js';
import type {
  KontorClient,
  KontorProduct,
  KontorShopType,
} from './kontor.client.js';

// Needs a real PostgreSQL, like catalog.spec.ts; Kontor is a stand-in.
// A run fetches the images of every Kontor product in the database whose
// images differ, so runs are tested only where no real Kontor products are
// (as in CI; locally, point DATABASE_URL at an empty database). Its runs
// are deleted afterwards (dated far ahead, so they are told apart).
// Manufacturers are left alone (kontor-manufacturers.spec.ts writes them).
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const sku = (n: number) => `test-${run}-${n}`;

describe.skipIf(!url)('Kontor product sync (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let service: KontorProductSyncService;
  let productsService: ProductsService;
  let imagesService: ProductImagesService;
  let shopId: string;
  let kontorCategory: string;
  let localCategory: string;
  /** What the stand-in Kontor has, per shop type. */
  let kontor: Partial<Record<KontorShopType, KontorProduct[]>> = {};
  let delay = 0;
  /** Products from Kontor that aren't this file's: no runs then. */
  let realKontorProducts = 0;
  const startedRuns: string[] = [];
  const imagesAsked: string[] = [];
  /** Image files the stand-in image server doesn't answer for. */
  let unreachable = new Set<string>();
  /** Image files the stand-in image server answers 404 for. */
  let missing = new Set<string>();
  /** When set, the stand-in image server refuses every file with 415. */
  let refusing = false;

  const article = (n: number, over: Partial<KontorProduct> = {}) => ({
    sku: sku(n),
    title: `Test article ${n}`,
    shortDescription: '',
    longDescription: '<P>Lang</P>',
    prices: { b2c: 1000, b2b: 800, edu: null },
    stock: 5,
    active: true,
    ean: '123',
    mpn: `M${n}`,
    manufacturerKontorId: null,
    minQuantity: null,
    quantityStep: null,
    categoryIds: [`K-${run}`],
    images: [`${sku(n)}_001.jpg`],
    updatedAt: '2099-01-01T00:00:00',
    ...over,
  });

  const mine = () =>
    db
      .select()
      .from(products)
      .where(like(products.sku, `test-${run}-%`))
      .orderBy(products.sku);

  const syncNow = async (kind: 'full' | 'changes') => {
    const started = await service.start(kind, 'manual');
    await service.idle();
    const [row] = await db
      .select()
      .from(kontorSyncRuns)
      .where(eq(kontorSyncRuns.id, started.id));
    return row;
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    [{ real: realKontorProducts }] = await db
      .select({ real: sql<number>`count(*)::int` })
      .from(products)
      .where(
        and(isNotNull(products.inKontor), not(like(products.sku, 'test-%'))),
      );
    const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
    productsService = new ProductsService(db, disk);
    imagesService = new ProductImagesService(db, disk);
    const client = {
      products: async (options: {
        shopType: KontorShopType;
        skip: number;
        updateFrom?: string | null;
      }) => {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        const all = options.skip === 0 ? (kontor[options.shopType] ?? []) : [];
        const rows = all.filter(
          (each) =>
            !options.updateFrom || (each.updatedAt ?? '') >= options.updateFrom,
        );
        return {
          products: rows,
          rows: rows.length,
          totalCount: rows.length,
          problems: [],
        };
      },
    } as unknown as KontorClient;
    const noManufacturers = {
      sync: async () => ({
        counts: { new: 0, renamed: 0, returned: 0 },
        warnings: [],
      }),
    } as unknown as KontorManufacturersService;
    const config = {
      get: (name: string) =>
        name === 'KONTOR_IMAGES_URL' ? 'https://images.test/' : undefined,
    } as unknown as ConfigService;
    service = new KontorProductSyncService(
      db,
      client,
      noManufacturers,
      imagesService,
      config,
    );
    // Every run this file starts is deleted afterwards, even one cut short.
    const start = service.start.bind(service);
    service.start = async (kind, trigger) => {
      const started = await start(kind, trigger);
      startedRuns.push(started.id);
      return started;
    };
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#c33' },
    })
      .png()
      .toBuffer();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        imagesAsked.push(String(input));
        const file = decodeURIComponent(String(input).split('/').pop()!);
        if (unreachable.has(file)) throw new TypeError('fetch failed');
        if (refusing) return new Response('blocked', { status: 415 });
        if (missing.has(file)) return new Response(null, { status: 404 });
        // A file named like a picture that isn't one.
        if (file.endsWith('_text.jpg')) return new Response('not a picture');
        if (file.endsWith('.svg')) {
          return new Response(
            '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#c33"/></svg>',
            { headers: { 'content-type': 'image/svg+xml' } },
          );
        }
        return new Response(new Uint8Array(png), {
          headers: { 'content-type': 'image/png' },
        });
      }),
    );

    const shop = await new ShopsService(db).create({
      name: `Kontor product test ${run}`,
      type: 'b2c',
      domain: null,
      kontorShopId: null,
      key: null,
      email: null,
      shippingFee: null,
      freeShippingFrom: null,
      paymentMethods: ['invoice'],
    });
    shopId = shop.id;
    const [k, l] = await db
      .insert(categories)
      .values([
        {
          shopId,
          name: 'From Kontor',
          slug: 'from-kontor',
          position: 0,
          kontorCategoryId: `K-${run}`,
        },
        { shopId, name: 'Made here', slug: 'made-here', position: 1 },
      ])
      .returning();
    kontorCategory = k.id;
    localCategory = l.id;
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    const ids = (await mine()).map((row) => row.id);
    if (ids.length) {
      await db
        .delete(productCategories)
        .where(inArray(productCategories.productId, ids));
      await db
        .delete(productImages)
        .where(inArray(productImages.productId, ids));
      await db.delete(products).where(inArray(products.id, ids));
    }
    await db.delete(categories).where(eq(categories.shopId, shopId));
    await db.delete(shops).where(eq(shops.id, shopId));
    // Their far-future cursor must not be where a real changes run starts.
    await service.idle();
    if (startedRuns.length) {
      await db
        .delete(kontorSyncRuns)
        .where(inArray(kontorSyncRuns.id, startedRuns));
    }
    await pool.end();
  });

  it('adds Kontor’s articles with their categories and images, read-only here', async (context) => {
    if (realKontorProducts > 0) context.skip();
    kontor = {
      B2C: [article(1), article(2, { images: [] })],
      B2B: [article(1, { title: 'Test article 1 (B2B)' }), article(2)],
    };
    const result = await syncNow('changes');
    expect(result.status).toBe('done');
    expect(result.counts).toMatchObject({ added: 2, imagesAdded: 1 });
    expect(result.cursor).toBe('2099-01-01T00:00:00');

    const [one, two] = await mine();
    expect(one).toMatchObject({
      nameB2c: 'Test article 1',
      nameB2b: 'Test article 1 (B2B)',
      nameEdu: '',
      longDescriptionB2c: '<p>Lang</p>',
      priceB2c: 1000,
      priceEdu: null,
      ean: '123',
      mpn: 'M1',
      inKontor: true,
    });
    expect(two.nameB2b).toBe('');
    expect((await productsService.get(one.id)).categoryIds).toEqual([
      kontorCategory,
    ]);
    expect(imagesAsked).toEqual([`https://images.test/${sku(1)}_001.jpg`]);
    expect(await imagesService.list(one.id)).toHaveLength(1);

    // Read-only: the whole product, its images and Kontor's categories.
    const {
      id: _id,
      inKontor: _i,
      kontorUpdatedAt: _k,
      ...fields
    } = await productsService.get(one.id);
    await expect(
      productsService.update(one.id, { ...fields, stock: 9 }),
    ).rejects.toThrow(ConflictException);
    await expect(imagesService.add(one.id, Buffer.from('x'))).rejects.toThrow(
      ConflictException,
    );
    // Categories made here can still be set; Kontor's stay as the sync
    // set them, whatever is sent.
    expect(
      (await productsService.setLocalCategories(one.id, [localCategory]))
        .categoryIds,
    ).toEqual([kontorCategory, localCategory].toSorted());
  });

  it('a changes run updates what changed and keeps links made here', async (context) => {
    if (realKontorProducts > 0) context.skip();
    kontor = {
      B2C: [
        article(1, {
          stock: 0,
          updatedAt: '2099-01-02T00:00:00',
          categoryIds: [],
        }),
        article(2, { images: [] }),
      ],
    };
    const result = await syncNow('changes');
    expect(result.counts).toMatchObject({ updated: 1, unchanged: 1 });
    expect(result.cursor).toBe('2099-01-02T00:00:00');
    const [one] = await mine();
    expect(one.stock).toBe(0);
    // B2B wasn't sent this time: its text stays.
    expect(one.nameB2b).toBe('Test article 1 (B2B)');
    // Out of Kontor's category, still in the one made here.
    expect((await productsService.get(one.id)).categoryIds).toEqual([
      localCategory,
    ]);
  });

  it('shows which shop type it reads, and that it waits for Kontor', async (context) => {
    if (realKontorProducts > 0) context.skip();
    delay = 300;
    kontor = { B2C: [article(7, { updatedAt: '2099-01-08T00:00:00' })] };
    const started = await service.start('changes', 'manual');
    try {
      // Kontor's first page is being awaited.
      let run = await service.current();
      for (let i = 0; i < 50 && run?.phase !== 'reading'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        run = await service.current();
      }
      expect(run).toMatchObject({
        phase: 'reading',
        detail: 'B2C (1 of 3)',
        done: 0,
      });
      expect(run!.stepStartedAt).not.toBeNull();
      expect(run!.phaseStartedAt).not.toBeNull();
      // Its page arrived: done of Kontor's total, then the next type.
      for (let i = 0; i < 50 && run?.detail !== 'B2B (2 of 3)'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        run = await service.current();
      }
      expect(run).toMatchObject({ detail: 'B2B (2 of 3)', done: 0, total: 0 });
    } finally {
      await service.stop();
      await service.idle();
      delay = 0;
      await db.delete(kontorSyncRuns).where(eq(kontorSyncRuns.id, started.id));
    }
  });

  it('runs one sync at a time, and stops when asked', async (context) => {
    if (realKontorProducts > 0) context.skip();
    delay = 300;
    const started = await service.start('changes', 'manual');
    await expect(service.start('changes', 'manual')).rejects.toThrow(
      ConflictException,
    );
    await service.stop();
    await service.idle();
    delay = 0;
    const [row] = await db
      .select()
      .from(kontorSyncRuns)
      .where(eq(kontorSyncRuns.id, started.id));
    expect(row.status).toBe('stopped');
    await db.delete(kontorSyncRuns).where(eq(kontorSyncRuns.id, started.id));
  });

  it('closes only a running run that its process stopped stamping', async (context) => {
    if (await service.current()) context.skip(); // a real sync runs here
    // Stamped just now: another API process is doing it; left alone.
    const [live] = await db
      .insert(kontorSyncRuns)
      .values({ kind: 'changes', trigger: 'manual', cursor: '2099-live' })
      .returning();
    try {
      await service.closeAbandoned();
      expect((await service.current())?.id).toBe(live.id);
      // Not stamped for minutes: its process stopped.
      const stale = new Date(Date.now() - 5 * 60_000);
      await db
        .update(kontorSyncRuns)
        .set({ heartbeatAt: stale })
        .where(eq(kontorSyncRuns.id, live.id));
      await service.closeAbandoned();
      const [row] = await db
        .select()
        .from(kontorSyncRuns)
        .where(eq(kontorSyncRuns.id, live.id));
      expect(row.status).toBe('interrupted');
      expect(row.finishedAt?.getTime()).toBe(stale.getTime());
    } finally {
      await db.delete(kontorSyncRuns).where(eq(kontorSyncRuns.id, live.id));
    }
  });

  it('a full run makes the products Kontor dropped inactive', async (context) => {
    if (realKontorProducts > 0) context.skip();

    kontor = { B2C: [article(2, { images: [] })] };
    const result = await syncNow('full');
    expect(result.counts).toMatchObject({ madeInactive: 1 });
    const [one] = await mine();
    expect(one).toMatchObject({ active: false, inKontor: false });
    await db.delete(kontorSyncRuns).where(eq(kontorSyncRuns.id, result.id));
  });

  it('tries failed images again in the next run, changed in Kontor or not', async (context) => {
    if (realKontorProducts > 0) context.skip();
    kontor = {
      B2C: [
        article(3, {
          images: [`${sku(3)}_001.jpg`, `${sku(3)}_002.jpg`],
          updatedAt: '2099-01-03T00:00:00',
        }),
      ],
    };
    unreachable = new Set([`${sku(3)}_002.jpg`]);
    const first = await syncNow('changes');
    expect(first.problems.some((p) => p.includes('fetch failed'))).toBe(true);
    const three = (await mine()).find((row) => row.sku === sku(3))!;
    expect(await imagesService.list(three.id)).toHaveLength(1);

    // Kontor changed nothing since; the image server answers again.
    unreachable = new Set();
    kontor = {};
    const second = await syncNow('changes');
    expect(second.counts).toMatchObject({ imagesAdded: 1 });
    // In Kontor's order: the one fetched now comes second.
    const files = await db
      .select({ file: productImages.kontorFile })
      .from(productImages)
      .where(eq(productImages.productId, three.id))
      .orderBy(productImages.position);
    expect(files.map((row) => row.file)).toEqual([
      `${sku(3)}_001.jpg`,
      `${sku(3)}_002.jpg`,
    ]);
  });

  it('leaves the rest for the next sync when the image server stops answering', async (context) => {
    if (realKontorProducts > 0) context.skip();
    const numbers = Array.from({ length: 30 }, (_, i) => 100 + i);
    kontor = {
      B2C: numbers.map((n) => article(n, { updatedAt: '2099-01-04T00:00:00' })),
    };
    unreachable = new Set(numbers.map((n) => `${sku(n)}_001.jpg`));
    const asked = imagesAsked.length;
    try {
      const result = await syncNow('changes');
      expect(result.status).toBe('done');
      // Given up after 20 in a row; the others already under way finish.
      expect(imagesAsked.length - asked).toBeLessThanOrEqual(
        SERVER_DOWN_AFTER + DOWNLOADS_AT_ONCE - 1,
      );
      expect(
        result.problems.some((p) => p.includes('stopped serving images')),
      ).toBe(true);
    } finally {
      unreachable = new Set();
    }
    // Next time they are fetched.
    kontor = {};
    const next = await syncNow('changes');
    expect(next.counts.imagesAdded).toBeGreaterThanOrEqual(30);
  });

  it('skips images that can never be taken until Kontor’s list changes', async (context) => {
    if (realKontorProducts > 0) context.skip();
    const svg = `${sku(5)}_002.svg`;
    const gone = `${sku(5)}_003.jpg`;
    const text = `${sku(5)}_text.jpg`;
    kontor = {
      B2C: [
        article(5, {
          images: [`${sku(5)}_001.jpg`, svg, gone, text],
          updatedAt: '2099-01-05T00:00:00',
        }),
      ],
    };
    missing = new Set([gone]);
    try {
      const first = await syncNow('changes');
      // The SVG is taken (as a PNG); the other two can't be.
      expect(first.counts).toMatchObject({ imagesAdded: 2, imageProblems: 2 });
      // Listed, with why, until Kontor fixes them.
      const leftOut = (await service.imagesLeftOut()).filter(
        (each) => each.sku === sku(5),
      );
      expect(leftOut).toEqual([
        expect.objectContaining({
          file: gone,
          reason: 'not on Kontor’s image server (HTTP 404)',
        }),
        expect.objectContaining({
          file: text,
          reason: 'not a JPEG, PNG, WebP or SVG picture (or a broken one)',
        }),
      ]);
      // Kontor unchanged: none is fetched or reported again.
      kontor = {};
      const asked = imagesAsked.length;
      const second = await syncNow('changes');
      expect(second.counts.imageProblems ?? 0).toBe(0);
      expect(imagesAsked.slice(asked).some((url) => url.includes(gone))).toBe(
        false,
      );
      // Kontor's list changes: every file is tried again.
      missing = new Set();
      kontor = {
        B2C: [
          article(5, {
            images: [`${sku(5)}_001.jpg`, gone, svg],
            updatedAt: '2099-01-06T00:00:00',
          }),
        ],
      };
      const third = await syncNow('changes');
      // The missing one is served now; the SVG is already here.
      expect(third.counts).toMatchObject({ imagesAdded: 1 });
      expect(third.counts.imageProblems ?? 0).toBe(0);
      expect(
        (await service.imagesLeftOut()).filter((each) => each.sku === sku(5)),
      ).toEqual([]);
    } finally {
      missing = new Set();
    }
  });

  it('a run whose row was closed meanwhile stops without writing over it', async (context) => {
    if (realKontorProducts > 0) context.skip();
    delay = 300;
    kontor = { B2C: [article(6, { updatedAt: '2099-01-07T00:00:00' })] };
    const started = await service.start('changes', 'manual');
    try {
      // This process's run, even once its row is closed: one at a time.
      await db
        .update(kontorSyncRuns)
        .set({ status: 'interrupted' })
        .where(eq(kontorSyncRuns.id, started.id));
      await expect(service.start('changes', 'manual')).rejects.toThrow(
        ConflictException,
      );
      await service.idle();
    } finally {
      delay = 0;
    }
    const [row] = await db
      .select()
      .from(kontorSyncRuns)
      .where(eq(kontorSyncRuns.id, started.id));
    expect(row.status).toBe('interrupted');
  });

  it('stops the image step when the image server refuses every file', async (context) => {
    if (realKontorProducts > 0) context.skip();
    const numbers = Array.from({ length: 30 }, (_, i) => 200 + i);
    kontor = {
      B2C: numbers.map((n) => article(n, { updatedAt: '2099-01-09T00:00:00' })),
    };
    refusing = true;
    const asked = imagesAsked.length;
    try {
      const result = await syncNow('changes');
      expect(imagesAsked.length - asked).toBeLessThanOrEqual(
        SERVER_DOWN_AFTER + DOWNLOADS_AT_ONCE - 1,
      );
      expect(
        result.problems.some(
          (p) => p.includes('stopped serving images') && p.includes('HTTP 415'),
        ),
      ).toBe(true);
    } finally {
      refusing = false;
    }
    // Not skipped for good: fetched once the server serves again.
    kontor = {};
    const next = await syncNow('changes');
    expect(next.counts.imagesAdded).toBeGreaterThanOrEqual(30);
  });
});
