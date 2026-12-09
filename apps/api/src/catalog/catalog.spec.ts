import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { ProductInputData, ShopInputData } from '@ecomshop/shared';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { products, shops } from '../db/schema.js';
import { ProductsService } from './products.service.js';
import { ShopsService } from './shops.service.js';

// Needs a real PostgreSQL: runs when DATABASE_URL is set (see
// drizzle-session.store.spec.ts). Uses its own domains and SKUs and
// removes its rows afterwards.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);

describe.skipIf(!url)('shops and products (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let shopsService: ShopsService;
  let productsService: ProductsService;
  const shopIds: string[] = [];
  const productIds: string[] = [];

  const shop = (name: string): ShopInputData => ({
    name,
    type: 'b2c',
    domain: `${name.toLowerCase()}-${run}.example.ch`,
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  });
  const product = (sku: string, ids: string[]): ProductInputData => ({
    sku: `${sku}-${run}`.toUpperCase(),
    name: `Product ${sku}`,
    description: '',
    prices: { b2c: 1290, b2b: 1100, edu: 990 },
    stock: 5,
    shopIds: ids,
  });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    shopsService = new ShopsService(db);
    productsService = new ProductsService(db);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db.delete(products).where(inArray(products.id, productIds));
    }
    if (shopIds.length) {
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('creates, edits, archives and restores a shop', async () => {
    const created = await shopsService.create(shop('Alpha'));
    shopIds.push(created.id);
    expect(created).toMatchObject({ name: 'Alpha', archivedAt: null });

    const edited = await shopsService.update(created.id, {
      ...shop('Alpha'),
      name: 'Alpha 2',
    });
    expect(edited.name).toBe('Alpha 2');

    const archived = await shopsService.archive(created.id);
    expect(archived.archivedAt).not.toBeNull();
    expect((await shopsService.list()).map((s) => s.id)).not.toContain(
      created.id,
    );
    expect((await shopsService.list(true)).map((s) => s.id)).toContain(
      created.id,
    );
    // Archiving twice keeps the first date.
    expect((await shopsService.archive(created.id)).archivedAt).toBe(
      archived.archivedAt,
    );

    expect((await shopsService.restore(created.id)).archivedAt).toBeNull();
  });

  it('refuses a second active shop on the same domain', async () => {
    const first = await shopsService.create(shop('Beta'));
    shopIds.push(first.id);
    await expect(shopsService.create(shop('Beta'))).rejects.toThrow(
      ConflictException,
    );

    // Archiving frees the domain; restoring the old one then conflicts.
    await shopsService.archive(first.id);
    const second = await shopsService.create(shop('Beta'));
    shopIds.push(second.id);
    await expect(shopsService.restore(first.id)).rejects.toThrow(
      ConflictException,
    );
  });

  it('answers 404 for an unknown shop', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(shopsService.get(missing)).rejects.toThrow(NotFoundException);
    await expect(shopsService.update(missing, shop('Gamma'))).rejects.toThrow(
      NotFoundException,
    );
  });

  it('stores a product with its shops and replaces them on edit', async () => {
    const a = await shopsService.create(shop('Delta'));
    const b = await shopsService.create(shop('Epsilon'));
    shopIds.push(a.id, b.id);

    const created = await productsService.create(product('p1', [a.id]));
    productIds.push(created.id);
    expect(created).toMatchObject({
      prices: { b2c: 1290, b2b: 1100, edu: 990 },
      shopIds: [a.id],
      archivedAt: null,
    });

    await productsService.update(created.id, product('p1', [b.id]));
    expect((await productsService.get(created.id)).shopIds).toEqual([b.id]);
    expect(
      (await productsService.list()).find((p) => p.id === created.id)?.shopIds,
    ).toEqual([b.id]);

    // An archived shop keeps its links, also through an edit…
    await shopsService.archive(b.id);
    expect((await productsService.get(created.id)).shopIds).toEqual([b.id]);
    await productsService.update(created.id, product('p1', [a.id, b.id]));
    expect((await productsService.get(created.id)).shopIds).toEqual(
      [a.id, b.id].sort(),
    );
    // …but gets no new ones.
    await expect(productsService.create(product('p4', [b.id]))).rejects.toThrow(
      BadRequestException,
    );
    await productsService.update(created.id, product('p1', [a.id]));
    await expect(
      productsService.update(created.id, product('p1', [a.id, b.id])),
    ).rejects.toThrow(BadRequestException);

    // A shop with products can't be deleted, only archived.
    await expect(
      db.delete(shops).where(eq(shops.id, a.id)),
    ).rejects.toMatchObject({ cause: { code: '23001' } }); // restrict_violation;
  });

  it('refuses unknown shops and leaves nothing half-saved', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(
      productsService.create(product('p2', [missing])),
    ).rejects.toThrow(BadRequestException);
    await expect(
      productsService.create(product('p2', ['not-a-uuid'])),
    ).rejects.toThrow(BadRequestException);
    const skus = (await productsService.list()).map((p) => p.sku);
    expect(skus).not.toContain(`P2-${run}`.toUpperCase());
  });

  it('refuses a duplicate SKU, and frees it on archive', async () => {
    const first = await productsService.create(product('p3', []));
    productIds.push(first.id);
    await expect(productsService.create(product('p3', []))).rejects.toThrow(
      ConflictException,
    );
    await productsService.archive(first.id);
    const second = await productsService.create(product('p3', []));
    productIds.push(second.id);
    await expect(productsService.restore(first.id)).rejects.toThrow(
      ConflictException,
    );
  });
});
