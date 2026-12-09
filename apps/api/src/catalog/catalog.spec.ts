import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  LONG_DESCRIPTION_MAX_LENGTH,
  SHORT_DESCRIPTION_MAX_LENGTH,
} from '@ecomshop/shared';
import type { ProductInputData, ShopInputData } from '@ecomshop/shared';
import { inArray } from 'drizzle-orm';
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
  const product = (sku: string): ProductInputData => ({
    sku: `${sku}-${run}`.toUpperCase(),
    name: { b2c: `Product ${sku}`, b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 1290, b2b: 1100, edu: 990 },
    stock: 5,
    active: false,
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

  it('creates, lists and edits a shop', async () => {
    const created = await shopsService.create(shop('Alpha'));
    shopIds.push(created.id);
    expect(created).toMatchObject({ name: 'Alpha' });
    expect((await shopsService.list()).map((s) => s.id)).toContain(created.id);

    const edited = await shopsService.update(created.id, {
      ...shop('Alpha'),
      name: 'Alpha 2',
    });
    expect(edited.name).toBe('Alpha 2');
    expect((await shopsService.get(created.id)).name).toBe('Alpha 2');
  });

  it('refuses a second shop on the same domain', async () => {
    const first = await shopsService.create(shop('Beta'));
    shopIds.push(first.id);
    await expect(shopsService.create(shop('Beta'))).rejects.toThrow(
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

  it('stores a product and replaces every field on edit', async () => {
    const created = await productsService.create({
      ...product('p1'),
      name: { b2c: 'Notebook', b2b: 'Notebook, 10 pack', edu: '' },
      shortDescription: {
        b2c: '<p>Dotted <b>pages</b></p>',
        b2b: '',
        edu: '<p onclick="x()">For class</p>',
      },
      longDescription: {
        b2c: '<p>Hello<script>alert(1)</script></p>',
        b2b: '',
        edu: '<p onclick="x()">School</p>',
      },
    });
    productIds.push(created.id);
    expect(created).toMatchObject({
      prices: { b2c: 1290, b2b: 1100, edu: 990 },
      name: { b2c: 'Notebook', b2b: 'Notebook, 10 pack', edu: '' },
      // Each version of both descriptions is cleaned before it is stored.
      shortDescription: {
        b2c: '<p>Dotted pages</p>',
        b2b: '',
        edu: '<p>For class</p>',
      },
      longDescription: { b2c: '<p>Hello</p>', b2b: '', edu: '<p>School</p>' },
      active: false,
    });

    await productsService.update(created.id, {
      ...product('p1'),
      name: { b2c: 'Renamed', b2b: '', edu: '' },
      active: true,
    });
    expect(await productsService.get(created.id)).toMatchObject({
      name: { b2c: 'Renamed', b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      active: true,
    });
    expect(
      (await productsService.list()).find((p) => p.id === created.id)?.active,
    ).toBe(true);
  });

  it('stores a product with only Edu texts and unset prices', async () => {
    const created = await productsService.create({
      ...product('p5'),
      name: { b2c: '', b2b: '', edu: 'Rechenrahmen' },
      prices: { b2c: null, b2b: null, edu: 990 },
    });
    productIds.push(created.id);
    expect(await productsService.get(created.id)).toMatchObject({
      name: { b2c: '', b2b: '', edu: 'Rechenrahmen' },
      prices: { b2c: null, b2b: null, edu: 990 },
    });
  });

  it('answers 404 for an unknown product', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(productsService.get(missing)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      productsService.update(missing, product('p2')),
    ).rejects.toThrow(NotFoundException);
  });

  it('refuses a long description that cleaning makes too long', async () => {
    // Each link gets rel="noopener nofollow" (24 characters) when cleaned.
    const link = '<a href="https://example.ch">x</a>';
    const links = Math.ceil(LONG_DESCRIPTION_MAX_LENGTH / link.length);
    const html = `<p>${link.repeat(links)}</p>`.slice(
      0,
      LONG_DESCRIPTION_MAX_LENGTH,
    );
    await expect(
      productsService.create({
        ...product('p4'),
        longDescription: { b2c: '', b2b: '', edu: html },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses a short description that cleaning makes too long', async () => {
    const link = '<a href="https://example.ch">x</a>';
    const html = `<p>${link.repeat(Math.floor((SHORT_DESCRIPTION_MAX_LENGTH - 7) / link.length))}</p>`;
    expect(html.length).toBeLessThanOrEqual(SHORT_DESCRIPTION_MAX_LENGTH);
    await expect(
      productsService.create({
        ...product('p6'),
        shortDescription: { b2c: html, b2b: '', edu: '' },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses a duplicate SKU', async () => {
    const first = await productsService.create(product('p3'));
    productIds.push(first.id);
    await expect(productsService.create(product('p3'))).rejects.toThrow(
      ConflictException,
    );
  });
});
