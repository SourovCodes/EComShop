import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InMemoryDisk } from '@nestjs/storage';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { categories, productImages, products, shops } from '../db/schema.js';
import { R2CopyService } from './r2-copy.service.js';

const service = (
  env: Record<string, string> = {},
  disk = new InMemoryDisk(),
  db = {} as NodePgDatabase,
) => new R2CopyService(db, disk, new ConfigService(env));

describe('R2CopyService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does nothing without the R2 keys', () => {
    const copier = service();
    const keys = vi.spyOn(copier, 'keys');
    copier.onApplicationBootstrap();
    expect(keys).not.toHaveBeenCalled();
  });

  it("logs bad R2 settings instead of stopping the API's start", () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    for (const env of <Record<string, string>[]>[
      { R2_ENDPOINT: 'https://account.eu.r2.cloudflarestorage.com' },
      {
        R2_ENDPOINT: 'not an address',
        R2_ACCESS_KEY_ID: 'id',
        R2_SECRET_ACCESS_KEY: 'secret',
      },
    ]) {
      const copier = service(env);
      expect(() => copier.onApplicationBootstrap()).not.toThrow();
    }
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('removes copies of files deleted while the pass ran', async () => {
    const source = new InMemoryDisk();
    const target = new InMemoryDisk();
    await source.put('kept.jpg', Buffer.from('k'));
    await source.put('deleted.jpg', Buffer.from('d'));
    const copier = service({}, target);
    vi.spyOn(copier, 'keys')
      .mockResolvedValueOnce(['kept.jpg', 'deleted.jpg'])
      .mockResolvedValueOnce(['kept.jpg']);

    const pass = await copier.pass(source);

    expect(pass.copied.sort()).toEqual(['deleted.jpg', 'kept.jpg']);
    expect(pass.removed).toEqual(['deleted.jpg']);
    expect(await target.exists('kept.jpg')).toBe(true);
    expect(await target.exists('deleted.jpg')).toBe(false);
  });

  it('stops the next pass on shutdown', async () => {
    vi.useFakeTimers();
    try {
      const copier = service({
        R2_ENDPOINT: 'https://account.eu.r2.cloudflarestorage.com',
        R2_ACCESS_KEY_ID: 'id',
        R2_SECRET_ACCESS_KEY: 'secret',
      });
      const pass = vi.spyOn(copier, 'pass').mockResolvedValue({
        copied: ['a.jpg'],
        present: 0,
        missing: [],
        failed: [],
        removed: [],
      });
      copier.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(0);
      expect(pass).toHaveBeenCalledTimes(1);
      copier.onApplicationShutdown();
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(pass).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('passes again until a later pass finds nothing left', async () => {
    vi.useFakeTimers();
    try {
      const copier = service({
        R2_ENDPOINT: 'https://account.eu.r2.cloudflarestorage.com',
        R2_ACCESS_KEY_ID: 'id',
        R2_SECRET_ACCESS_KEY: 'secret',
      });
      const empty = {
        copied: [],
        present: 2,
        missing: [],
        failed: [],
        removed: [],
      };
      // The first pass finds nothing too, but the replaced container may
      // still store files in R2, so it doesn't count.
      const pass = vi.spyOn(copier, 'pass').mockResolvedValue(empty);
      const log = vi.spyOn(Logger.prototype, 'log');
      copier.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(0);
      expect(log).not.toHaveBeenCalledWith(
        expect.stringContaining('can be removed'),
      );
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(pass).toHaveBeenCalledTimes(2);
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('can be removed'),
      );
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(pass).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

// Needs a real PostgreSQL, like catalog.spec.ts.
const url = process.env.DATABASE_URL;

describe.skipIf(!url)('R2CopyService.keys (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  const productId = randomUUID();
  const shopId = randomUUID();
  const categoryId = randomUUID();
  const run = randomUUID().slice(0, 8);

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    await db.insert(products).values({
      id: productId,
      sku: `R2COPY-${run}`,
      nameB2c: 'R2 copy test',
    } as typeof products.$inferInsert);
    await db.insert(productImages).values({
      productId,
      position: 0,
      key: `products/${productId}/a.jpg`,
      thumbnailKey: `products/${productId}/a-thumb.webp`,
      contentType: 'image/jpeg',
      width: 1,
      height: 1,
      size: 1,
    });
    await db.insert(shops).values({
      id: shopId,
      name: `R2 copy ${run}`,
      type: 'b2c',
      paymentMethods: [],
    });
    await db.insert(categories).values([
      {
        id: categoryId,
        shopId,
        position: 0,
        name: 'With picture',
        slug: `with-picture-${run}`,
        imageKey: `categories/${categoryId}/p.png`,
        imageThumbnailKey: `categories/${categoryId}/p-thumb.webp`,
        imageWidth: 1,
        imageHeight: 1,
      },
      {
        shopId,
        position: 1,
        name: 'Without',
        slug: `without-${run}`,
      },
    ]);
  });

  afterAll(async () => {
    await db.delete(categories).where(eq(categories.shopId, shopId));
    await db.delete(shops).where(eq(shops.id, shopId));
    await db
      .delete(productImages)
      .where(eq(productImages.productId, productId));
    await db.delete(products).where(eq(products.id, productId));
    await pool.end();
  });

  it('lists product images, thumbnails and category pictures once each', async () => {
    const keys = await service({}, new InMemoryDisk(), db).keys();
    expect(keys).toEqual(
      expect.arrayContaining([
        `products/${productId}/a.jpg`,
        `products/${productId}/a-thumb.webp`,
        `categories/${categoryId}/p.png`,
        `categories/${categoryId}/p-thumb.webp`,
      ]),
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain(null);
  });
});
