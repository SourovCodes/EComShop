import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  LONG_DESCRIPTION_MAX_LENGTH,
  productListQuerySchema,
  normalizeDomain,
  shopInputSchema,
  shopListQuerySchema,
  SHOPS,
  SHORT_DESCRIPTION_MAX_LENGTH,
} from '@ecomshop/shared';
import type { ProductInputData } from '@ecomshop/shared';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { InMemoryDisk } from '@nestjs/storage';
import { Pool } from 'pg';
import { productImages, products, shops } from '../db/schema.js';
import { ProductsService } from './products.service.js';
import { ShopsService, type NewShop } from './shops.service.js';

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
  const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
  const shopIds: string[] = [];
  const productIds: string[] = [];

  const shop = (name: string): NewShop => ({
    name,
    type: 'b2c',
    domain: `${name.toLowerCase()}-${run}.example.ch`,
    kontorShopId: null,
    paymentMethods: ['invoice'],
    key: `test-${crypto.randomUUID()}`,
  });
  const product = (sku: string): ProductInputData => ({
    sku: `${sku}-${run}`.toUpperCase(),
    name: { b2c: `Product ${sku}`, b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 1290, b2b: 1100, edu: 990 },
    stock: 5,
    active: false,
    categoryIds: [],
    manufacturerId: null,
    ean: '',
    mpn: '',
    minQuantity: null,
    quantityStep: null,
  });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    shopsService = new ShopsService(db);
    productsService = new ProductsService(db, disk);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productImages)
        .where(inArray(productImages.productId, productIds));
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
    const listed = await shopsService.list(
      shopListQuerySchema.parse({ q: `alpha-${run}` }),
    );
    expect(listed.items.map((s) => s.id)).toEqual([created.id]);

    const edited = await shopsService.update(created.id, {
      domain: `alpha2-${run}.example.ch`,
      kontorShopId: null,
      paymentMethods: ['stripe'],
      settings: {},
    });
    expect(edited).toMatchObject({
      name: 'Alpha',
      key: created.key,
      domain: `alpha2-${run}.example.ch`,
      paymentMethods: ['stripe'],
    });
    expect((await shopsService.get(created.id)).domain).toBe(
      `alpha2-${run}.example.ch`,
    );
    // A shop that isn't in code has no settings of its own: what is sent
    // is left aside, so saving its domain still works.
    expect(
      await shopsService.update(created.id, {
        ...edited,
        settings: { phone: '1' },
      }),
    ).toMatchObject({ settings: {} });
  });

  it('gives each shop in code its row, and keeps what was edited', async () => {
    await shopsService.ensureCodedShops();
    const [row] = await db
      .select()
      .from(shops)
      .where(eq(shops.key, '3ag-education'));
    expect(row).toMatchObject({ name: '3ag Education', type: 'edu' });
    const settings = { ...SHOPS['3ag-education'].defaults, phone: '061 000' };
    const input = {
      domain: row.domain,
      kontorShopId: row.kontorShopId,
      paymentMethods: row.paymentMethods,
    };
    try {
      await shopsService.update(row.id, { ...input, settings });
      await db.update(shops).set({ name: 'Old' }).where(eq(shops.id, row.id));
      await shopsService.ensureCodedShops();
      expect(await shopsService.get(row.id)).toMatchObject({
        name: '3ag Education',
        settings,
      });
      await expect(
        shopsService.update(row.id, {
          ...input,
          settings: { ...settings, email: 'nobody' },
        }),
      ).rejects.toThrow(/Settings: email/);
      // Left out: the stored settings stay.
      expect(await shopsService.update(row.id, input)).toMatchObject({
        settings,
      });
    } finally {
      await shopsService.update(row.id, { ...input, settings: row.settings });
    }
  });

  it('keeps a Kontor shop id, and takes it away again', async () => {
    const created = await shopsService.create({
      ...shop('Kontor'),
      kontorShopId: 'wc-12',
    });
    shopIds.push(created.id);
    expect(created.kontorShopId).toBe('wc-12');
    expect((await shopsService.get(created.id)).kontorShopId).toBe('wc-12');
    // As the controller passes it: trimmed, empty for none.
    expect(
      (
        await shopsService.update(
          created.id,
          shopInputSchema.parse({ ...created, kontorShopId: ' wc-13 ' }),
        )
      ).kontorShopId,
    ).toBe('wc-13');
    const cleared = await shopsService.update(
      created.id,
      shopInputSchema.parse({ ...created, kontorShopId: '' }),
    );
    expect(cleared.kontorShopId).toBeNull();
  });

  it('lets several shops have no domain', async () => {
    const first = await shopsService.create({
      ...shop('Nodomain'),
      domain: null,
    });
    const second = await shopsService.create({
      ...shop('Nodomain2'),
      domain: null,
    });
    shopIds.push(first.id, second.id);
    expect([first.domain, second.domain]).toEqual([null, null]);
    // The start-up fill leaves them alone (nothing to show).
    await shopsService.fillDomainDisplay();
    const [row] = await db
      .select({ domainDisplay: shops.domainDisplay })
      .from(shops)
      .where(eq(shops.id, first.id));
    expect(row.domainDisplay).toBeNull();
    // A domain can be added later, and taken away again.
    const named = await shopsService.update(first.id, {
      ...first,
      domain: `nodomain-${run}.example.ch`,
    });
    expect(named.domain).toMatch(/^nodomain-/);
    const cleared = await shopsService.update(first.id, {
      ...first,
      domain: null,
    });
    expect(cleared.domain).toBeNull();
  });

  it('refuses a second shop on the same domain', async () => {
    const first = await shopsService.create(shop('Beta'));
    shopIds.push(first.id);
    await expect(shopsService.create(shop('Beta'))).rejects.toThrow(
      ConflictException,
    );
  });

  it('pages, searches and filters shops by type, by name', async () => {
    const tag = `pg${run}`;
    const made = await Promise.all(
      [
        ['Shop 10', 'b2c'],
        ['Shop 2', 'b2b'],
        ['Shop 1', 'edu'],
      ].map(([name, type]) =>
        shopsService.create({
          ...shop(`${name.replace(' ', '')}${tag}`),
          name: `${tag} ${name}`,
          type: type as NewShop['type'],
        }),
      ),
    );
    shopIds.push(...made.map((s) => s.id));
    const list = (query: object) =>
      shopsService.list(shopListQuerySchema.parse({ q: tag, ...query }));

    // Natural order: 1, 2, 10.
    const first = await list({ limit: 2 });
    expect(first.total).toBe(3);
    expect(first.items.map((s) => s.name)).toEqual([
      `${tag} Shop 1`,
      `${tag} Shop 2`,
    ]);
    expect(first.nextOffset).toBe(2);
    const second = await list({ limit: 2, offset: 2 });
    expect(second.items.map((s) => s.name)).toEqual([`${tag} Shop 10`]);
    expect(second.nextOffset).toBeNull();

    const b2b = await list({ type: 'b2b' });
    expect(b2b.items.map((s) => s.name)).toEqual([`${tag} Shop 2`]);

    // The domain matches too, and % is plain text.
    expect((await list({ q: `shop10${tag}-` })).total).toBe(1);
    expect((await list({ q: `${tag}%` })).total).toBe(0);
  });

  it('finds a domain by the letters it is shown with', async () => {
    // As the controller passes it: normalised to punycode.
    const created = await shopsService.create({
      ...shop('Umlaut'),
      domain: normalizeDomain(`bücher-${run}.example.ch`),
    });
    shopIds.push(created.id);
    expect(created.domain).toMatch(/^xn--/);
    const found = await shopsService.list(
      shopListQuerySchema.parse({ q: `BÜCHER-${run}` }),
    );
    expect(found.items.map((s) => s.id)).toEqual([created.id]);

    // Rows saved without it (the seed) get it when the API starts.
    await db
      .update(shops)
      .set({ domainDisplay: null })
      .where(eq(shops.id, created.id));
    await shopsService.fillDomainDisplay();
    const [row] = await db.select().from(shops).where(eq(shops.id, created.id));
    expect(row.domainDisplay).toBe(`bücher-${run}.example.ch`);
  });

  it('answers 404 for an unknown shop', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(shopsService.get(missing)).rejects.toThrow(NotFoundException);
    await expect(
      shopsService.update(missing, { ...shop('Gamma'), settings: {} }),
    ).rejects.toThrow(NotFoundException);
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
      categoryIds: [],
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
      inKontor: null,
      kontorUpdatedAt: null,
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
    const page = await productsService.list(
      productListQuerySchema.parse({ q: created.sku }),
    );
    expect(page.items.map((p) => [p.id, p.active])).toEqual([
      [created.id, true],
    ]);
  });

  it('pages, searches, filters and sorts the list', async () => {
    // Only this run's products: their SKUs end in the run's suffix.
    const list = (query: Record<string, unknown>) =>
      productsService.list(productListQuerySchema.parse({ q: run, ...query }));
    const make = async (
      sku: string,
      name: string,
      change: Partial<ProductInputData>,
    ) => {
      const created = await productsService.create({
        ...product(sku),
        name: { b2c: '', b2b: '', edu: name },
        ...change,
      });
      productIds.push(created.id);
      return created.sku;
    };
    const a = await make('list-a', `Apple ${run}`, { stock: 0 });
    const b = await make('list-b', `Banana ${run}`, {
      stock: 3,
      active: true,
      prices: { b2c: 500, b2b: null, edu: 400 },
    });
    const c = await make('list-c', `Cherry ${run}`, {
      stock: 50,
      active: true,
      prices: { b2c: 900, b2b: 800, edu: 700 },
    });
    const skus = (page: { items: { sku: string }[] }) =>
      page.items.map((p) => p.sku).filter((sku) => [a, b, c].includes(sku));

    // The title shown is the first filled version: Edu here.
    expect(skus(await list({}))).toEqual([a, b, c]);
    expect(skus(await list({ dir: 'desc' }))).toEqual([c, b, a]);
    // B2B: c 800, a 1100, b unset. Unset prices last, in both directions.
    expect(skus(await list({ sort: 'b2b' }))).toEqual([c, a, b]);
    expect(skus(await list({ sort: 'b2b', dir: 'desc' }))).toEqual([a, c, b]);
    expect(skus(await list({ sort: 'stock', dir: 'desc' }))).toEqual([c, b, a]);

    expect(skus(await list({ q: `banana ${run}` }))).toEqual([b]);
    expect(skus(await list({ q: b.toLowerCase() }))).toEqual([b]);
    // % and _ are searched as text, not as wildcards.
    expect((await list({ q: `%${run}` })).total).toBe(0);
    expect(skus(await list({ status: 'inactive' }))).toEqual([a]);
    expect(skus(await list({ issue: 'no-price' }))).toEqual([b]);
    expect(skus(await list({ issue: 'low-stock' }))).toEqual([b]);
    expect(skus(await list({ issue: 'out-of-stock' }))).toEqual([a]);

    const first = await list({ q: 'list-', limit: 2 });
    expect(first).toMatchObject({ total: 3, nextOffset: 2 });
    expect(first.items[0]).not.toHaveProperty('longDescription');
    const last = await list({ q: 'list-', limit: 2, offset: 2 });
    expect(last.nextOffset).toBeNull();
    expect([...first.items, ...last.items].map((p) => p.sku)).toEqual([
      a,
      b,
      c,
    ]);

    const stats = await productsService.stats();
    expect(stats.total).toBeGreaterThanOrEqual(3);
    expect(stats.noPrice).toBeGreaterThanOrEqual(1);
  });

  it('counts what can be sold, for the dashboard', async () => {
    // The counts are over every product, so compare before and after
    // adding four known ones (no other test file creates products).
    const before = await productsService.stats();
    const make = async (sku: string, change: Partial<ProductInputData>) => {
      const created = await productsService.create({
        ...product(sku),
        ...change,
      });
      productIds.push(created.id);
    };
    const priced = { b2c: 900, b2b: 800, edu: 700 };
    // Ready: active, in stock, every price.
    await make('stats-ready', { active: true, stock: 5, prices: priced });
    // Active, in stock, no B2B price: B2C and Edu shops sell it.
    await make('stats-no-b2b', {
      active: true,
      stock: 5,
      prices: { ...priced, b2b: null },
    });
    // Active, none left.
    await make('stats-empty', { active: true, stock: 0, prices: priced });
    // Inactive, in stock.
    await make('stats-inactive', { active: false, stock: 5, prices: priced });
    const after = await productsService.stats();

    expect({
      total: after.total - before.total,
      active: after.active - before.active,
      noPrice: after.noPrice - before.noPrice,
      lowStock: after.lowStock - before.lowStock,
      outOfStock: after.outOfStock - before.outOfStock,
      ready: after.ready - before.ready,
      activeOutOfStock: after.activeOutOfStock - before.activeOutOfStock,
      forSale: {
        b2c: after.forSale.b2c - before.forSale.b2c,
        b2b: after.forSale.b2b - before.forSale.b2b,
        edu: after.forSale.edu - before.forSale.edu,
      },
    }).toEqual({
      total: 4,
      active: 3,
      noPrice: 1,
      lowStock: 3,
      outOfStock: 1,
      ready: 1,
      activeOutOfStock: 1,
      forSale: { b2c: 2, b2b: 1, edu: 2 },
    });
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

  it('sorts titles with numbers by value and umlauts with their letter', async () => {
    const names = [
      `10 Boxes ${run}`,
      `2 Boxes ${run}`,
      `Äpfel ${run}`,
      `Birnen ${run}`,
    ];
    for (const [i, name] of names.entries()) {
      const created = await productsService.create({
        ...product(`sort-${i}`),
        name: { b2c: name, b2b: '', edu: '' },
      });
      productIds.push(created.id);
    }
    const page = await productsService.list(
      productListQuerySchema.parse({ q: `sort-` }),
    );
    expect(
      page.items.map((p) => p.name.b2c).filter((n) => n.endsWith(run)),
    ).toEqual([
      `2 Boxes ${run}`,
      `10 Boxes ${run}`,
      `Äpfel ${run}`,
      `Birnen ${run}`,
    ]);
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
