import { randomBytes } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { WordPressCategorySendPreview } from '@ecomshop/shared';
import { AppModule } from '../app.module.js';
import {
  adminUsers,
  categories,
  products,
  shops,
  shopWordPress,
  shopWordPressCategories,
} from '../db/schema.js';

// Connecting a shop to WordPress, over HTTP against a real PostgreSQL, with
// WooCommerce stood in for by a mocked fetch.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const password = 'a long test password';
const key = `ck_${'a1'.repeat(20)}`;
const secret = `cs_${'b2'.repeat(20)}`;
const otherKey = `ck_${'c3'.repeat(20)}`;

/** A fetch call's address, whatever form it came in. */
const href = (input: string | URL | Request) =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

describe.skipIf(!url)('WordPress connections (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: NodePgDatabase;
  let cookie = '';
  let userId = '';
  let shopId = '';
  const savedSecretsKey = process.env.SECRETS_KEY;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.SECRETS_KEY = randomBytes(32).toString('base64');
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    const passwordHash = await module.get(PasswordHasher).hash(password);
    const [user] = await db
      .insert(adminUsers)
      .values({ email: `wp-${run}@test.ch`, passwordHash, role: 'admin' })
      .returning();
    userId = user.id;
    const response = await http()
      .post('/auth/sign-in')
      .send({ email: user.email, password })
      .expect(200);
    cookie = (
      ([] as string[])
        .concat(response.headers['set-cookie'] ?? [])
        .find((line) => line.startsWith('__Host-sid=')) ?? ''
    ).split(';')[0];
    const [shop] = await db
      .insert(shops)
      .values({ name: `WP ${run}`, type: 'b2c', paymentMethods: ['invoice'] })
      .returning();
    shopId = shop.id;
  });

  // Each test starts with the shop not connected.
  beforeEach(async () => {
    await db
      .delete(shopWordPressCategories)
      .where(eq(shopWordPressCategories.shopId, shopId));
    await db.delete(shopWordPress).where(eq(shopWordPress.shopId, shopId));
    await db.delete(categories).where(eq(categories.shopId, shopId));
  });

  afterEach(() => vi.restoreAllMocks());

  /** Connects the shop to https://shop.example.ch with `key` and `secret`. */
  const connect = () =>
    http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'https://shop.example.ch',
        consumerKey: key,
        consumerSecret: secret,
      })
      .expect(200);

  /** The Authorization header of the first call with one. */
  const sentAuth = (fetch: { mock: { calls: [unknown, RequestInit?][] } }) =>
    fetch.mock.calls
      .map(
        ([, init]) =>
          (init?.headers as Record<string, string> | undefined)?.Authorization,
      )
      .find(Boolean);

  /** Stands in for a WooCommerce site named `name` with 7 of everything. */
  const wooCommerce = (name: string) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(href(input)).pathname;
      return path === '/wp-json/'
        ? Response.json({ name, namespaces: ['wc/v3'] })
        : Response.json([], { headers: { 'x-wp-total': '7' } });
    });

  afterAll(async () => {
    if (shopId) {
      await db
        .delete(shopWordPressCategories)
        .where(eq(shopWordPressCategories.shopId, shopId));
      await db.delete(shopWordPress).where(eq(shopWordPress.shopId, shopId));
      await db.delete(categories).where(eq(categories.shopId, shopId));
      await db.delete(shops).where(eq(shops.id, shopId));
    }
    if (userId) {
      await db.delete(adminUsers).where(inArray(adminUsers.id, [userId]));
    }
    await app.close();
    await pool.end();
    process.env.SECRETS_KEY = savedSecretsKey;
  });

  it('connects a shop, keeping the keys encrypted and unanswered', async () => {
    await http()
      .get(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .expect(200, { connection: null });
    // A new connection needs both keys.
    await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({ url: 'shop.example.ch', consumerKey: '', consumerSecret: '' })
      .expect(400);
    const saved = await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'shop.example.ch/wp-admin/',
        consumerKey: key,
        consumerSecret: secret,
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      url: 'https://shop.example.ch',
      // Not the live API, not a .local test site.
      writeAccess: 'off',
      consumerKeyHint: 'ck_…a1a1',
    });
    expect(JSON.stringify(saved.body)).not.toContain(secret);
    const [row] = await db
      .select()
      .from(shopWordPress)
      .where(eq(shopWordPress.shopId, shopId));
    expect(row.consumerKey).not.toContain(key);
    expect(row.consumerSecret).not.toContain(secret);
    expect(row.consumerKey.startsWith('v1.')).toBe(true);
  });

  it('keeps a saved secret when only the key changes', async () => {
    await connect();
    const changed = await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'https://shop.example.ch',
        consumerKey: otherKey,
        consumerSecret: '',
      })
      .expect(200);
    expect(changed.body.consumerKeyHint).toBe('ck_…c3c3');
    const fetch = wooCommerce('Shop');
    await http()
      .post(`/shops/${shopId}/wordpress/test`)
      .set('Cookie', cookie)
      .expect(200, { siteName: 'Shop', products: 7, categories: 7 });
    expect(sentAuth(fetch)).toBe(
      `Basic ${Buffer.from(`${otherKey}:${secret}`).toString('base64')}`,
    );
  });

  it('never sends saved keys to a new address: they are needed again', async () => {
    await connect();
    const refused = await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'https://shop-example.ch',
        consumerKey: '',
        consumerSecret: '',
      })
      .expect(400);
    expect(refused.body.message).toContain('enter the consumer key and secret');
    await http()
      .get(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .expect((response) =>
        expect(response.body.connection.url).toBe('https://shop.example.ch'),
      );
    // With both keys, the new address is taken.
    await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'https://shop2.example.ch',
        consumerKey: otherKey,
        consumerSecret: secret,
      })
      .expect(200);
    const fetch = wooCommerce('Shop 2');
    await http()
      .post(`/shops/${shopId}/wordpress/test`)
      .set('Cookie', cookie)
      .expect(200);
    expect(String(href(fetch.mock.calls[0][0]))).toContain(
      'https://shop2.example.ch/',
    );
  });

  it('lets .local test sites be written to (writeAccess)', async () => {
    const saved = await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'http://my-shop.local',
        consumerKey: key,
        consumerSecret: secret,
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      url: 'http://my-shop.local',
      writeAccess: 'test-site',
    });
  });

  it('passes WooCommerce’s refusals on as 502', async () => {
    await connect();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ code: 'rest_no_route' }, { status: 404 }),
    );
    const failed = await http()
      .post(`/shops/${shopId}/wordpress/test`)
      .set('Cookie', cookie)
      .expect(502);
    expect(failed.body.message).toContain('No WordPress REST API');
  });

  it('disconnects, and then has nothing to test (409)', async () => {
    await connect();
    await http()
      .delete(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .expect(204);
    await http()
      .get(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .expect(200, { connection: null });
    const untested = await http()
      .post(`/shops/${shopId}/wordpress/test`)
      .set('Cookie', cookie)
      .expect(409);
    expect(untested.body.message).toContain('isn’t connected');
    // Saving with kept keys after a disconnect asks for them again.
    await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'https://shop.example.ch',
        consumerKey: '',
        consumerSecret: '',
      })
      .expect(400);
  });

  it('answers 404 for an unknown shop and 400 for a bad address', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    const missing = await http()
      .get(`/shops/${unknown}/wordpress`)
      .set('Cookie', cookie)
      .expect(404);
    expect(missing.body.message).toBe('Shop not found');
    await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'ftp://shop.example.ch',
        consumerKey: key,
        consumerSecret: secret,
      })
      .expect(400);
  });

  it('previews the takeover: SKUs and category names matched', async () => {
    await http()
      .get(`/shops/${shopId}/wordpress/preview`)
      .set('Cookie', cookie)
      .expect(409);
    await connect();
    const sku = `WP-${run}`;
    const [product] = await db
      .insert(products)
      .values({ sku, nameB2c: 'Ours', active: true })
      .returning();
    const [category] = await db
      .insert(categories)
      .values({ shopId, name: 'Bücher', slug: 'buecher', position: 0 })
      .returning();
    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = new URL(href(input));
        const totals = { 'x-wp-total': '2', 'x-wp-totalpages': '1' };
        return url.pathname === '/wp-json/wc/v3/products'
          ? Response.json(
              [
                {
                  id: 11,
                  sku: sku.toLowerCase(),
                  name: 'Theirs',
                  status: 'draft',
                  type: 'simple',
                },
                {
                  id: 12,
                  sku: '',
                  name: 'Only there',
                  status: 'publish',
                  type: 'simple',
                },
              ],
              { headers: totals },
            )
          : Response.json(
              [
                { id: 21, name: 'bücher', parent: 0 },
                { id: 22, name: 'Uncategorized', parent: 0 },
              ],
              { headers: totals },
            );
      });
      const preview = await http()
        .get(`/shops/${shopId}/wordpress/preview`)
        .set('Cookie', cookie)
        .expect(200);
      expect(preview.body.products.matched).toEqual({
        total: 1,
        items: [
          {
            ours: { id: product.id, sku, name: 'Ours', active: true },
            woo: {
              id: 11,
              sku: sku.toLowerCase(),
              name: 'Theirs',
              status: 'draft',
              type: 'simple',
            },
          },
        ],
      });
      expect(preview.body.products.unknown.items).toEqual([
        expect.objectContaining({ id: 12 }),
      ]);
      expect(preview.body.categories).toEqual({
        matched: {
          total: 1,
          items: [{ path: ['Bücher'], id: category.id, wooId: 21 }],
        },
        toCreate: { total: 0, items: [] },
        unknown: {
          total: 1,
          items: [{ path: ['Uncategorized'], id: null, wooId: 22 }],
        },
      });
    } finally {
      await db.delete(categories).where(eq(categories.id, category.id));
      await db.delete(products).where(eq(products.id, product.id));
    }
  });

  /**
   * A WooCommerce site keeping its own categories: lists them, and takes
   * batch creates, updates and deletes as WooCommerce does.
   */
  function wooCategories(
    start: Array<{ id: number; name: string; parent?: number }>,
  ) {
    const store = new Map(
      start.map((c) => [
        c.id,
        { parent: 0, menu_order: 0, slug: c.name.toLowerCase(), ...c },
      ]),
    );
    let nextId = 100;
    const batches: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(href(input));
      if (url.pathname === '/wp-json/wc/v3/products/categories') {
        const all = [...store.values()];
        return Response.json(all, {
          headers: {
            'x-wp-total': String(all.length),
            'x-wp-totalpages': all.length ? '1' : '0',
          },
        });
      }
      if (url.pathname === '/wp-json/wc/v3/products/categories/batch') {
        const body = JSON.parse(init?.body as string) as {
          create?: Array<Record<string, unknown>>;
          update?: Array<Record<string, unknown> & { id: number }>;
          delete?: number[];
        };
        batches.push(body);
        return Response.json({
          create: (body.create ?? []).map((c) => {
            const id = nextId++;
            store.set(id, {
              id,
              name: String(c.name),
              parent: Number(c.parent ?? 0),
              menu_order: Number(c.menu_order ?? 0),
              slug: String(c.slug),
            });
            return { id };
          }),
          update: (body.update ?? []).map((c) => {
            const old = store.get(c.id);
            if (!old) return { id: 0, error: { message: 'Invalid ID.' } };
            store.set(c.id, { ...old, ...c } as typeof old);
            return { id: c.id };
          }),
          delete: (body.delete ?? []).map((id) => {
            store.delete(id);
            return { id };
          }),
        });
      }
      throw new Error(`unexpected request: ${url.href}`);
    });
    return { store, batches };
  }

  const category = async (
    name: string,
    parentId: string | null = null,
    position = 0,
    active = true,
  ) => {
    const [row] = await db
      .insert(categories)
      .values({
        shopId,
        name,
        slug: name.toLowerCase(),
        parentId,
        position,
        active,
      })
      .returning();
    return row.id;
  };

  const sendPreview = async () =>
    (
      await http()
        .get(`/shops/${shopId}/wordpress/categories/send`)
        .set('Cookie', cookie)
        .expect(200)
    ).body as WordPressCategorySendPreview;

  it('sends categories to a .local test site, then follows them', async () => {
    await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'http://my-shop.local',
        consumerKey: key,
        consumerSecret: secret,
      })
      .expect(200);
    const books = await category('Bücher');
    const novels = await category('Romane', books);
    await category('Spielzeug', null, 1, false);
    const woo = wooCategories([
      { id: 1, name: 'bücher' },
      { id: 2, name: 'Uncategorized' },
    ]);

    const first = await sendPreview();
    expect(first.writeAccess).toBe('test-site');
    expect(first.items.map((i) => [i.path.join(' › '), i.action])).toEqual([
      ['Bücher', 'update'],
      ['Bücher › Romane', 'create'],
      ['Spielzeug', 'skip'],
    ]);
    expect(first.counts).toMatchObject({ leftAlone: 1, update: 1, create: 1 });

    // A stale fingerprint is refused, and nothing is written.
    await http()
      .post(`/shops/${shopId}/wordpress/categories/send`)
      .set('Cookie', cookie)
      .send({ fingerprint: 'stale' })
      .expect(409);
    expect(woo.batches).toEqual([]);

    const sent = await http()
      .post(`/shops/${shopId}/wordpress/categories/send`)
      .set('Cookie', cookie)
      .send({ fingerprint: first.fingerprint })
      .expect(200);
    expect(sent.body).toEqual({
      created: 1,
      updated: 1,
      // Bücher was found and renamed: it counts as changed, as previewed.
      linked: 0,
      deleted: 0,
      problems: [],
      stopped: null,
    });
    const romane = [...woo.store.values()].find((c) => c.name === 'Romane');
    expect(romane).toMatchObject({ parent: 1, slug: 'romane', menu_order: 0 });
    expect(woo.store.get(1)).toMatchObject({ name: 'Bücher', slug: 'bücher' });
    const links = await db
      .select()
      .from(shopWordPressCategories)
      .where(eq(shopWordPressCategories.shopId, shopId));
    expect(
      links
        .map((l) => [l.categoryId, l.wooId])
        .sort((a, b) => Number(a[1]) - Number(b[1])),
    ).toEqual([
      [books, 1],
      [novels, romane?.id],
    ]);

    // Everything sent: nothing to do.
    const again = await sendPreview();
    expect(again.counts).toMatchObject({
      create: 0,
      update: 0,
      link: 0,
      delete: 0,
      unchanged: 2,
    });

    // Deleted here: deleted there on the next send, and the link goes.
    await db.delete(categories).where(eq(categories.id, novels));
    const third = await sendPreview();
    expect(third.items.at(-1)).toMatchObject({
      id: null,
      path: ['Bücher', 'Romane'],
      action: 'delete',
    });
    const deleted = await http()
      .post(`/shops/${shopId}/wordpress/categories/send`)
      .set('Cookie', cookie)
      .send({ fingerprint: third.fingerprint })
      .expect(200);
    expect(deleted.body).toMatchObject({ deleted: 1, problems: [] });
    expect(woo.store.has(romane?.id ?? 0)).toBe(false);
    const left = await db
      .select()
      .from(shopWordPressCategories)
      .where(eq(shopWordPressCategories.shopId, shopId));
    expect(left.map((l) => l.wooId)).toEqual([1]);

    // A new address forgets the links.
    await http()
      .put(`/shops/${shopId}/wordpress`)
      .set('Cookie', cookie)
      .send({
        url: 'http://other.local',
        consumerKey: key,
        consumerSecret: secret,
      })
      .expect(200);
    const none = await db
      .select()
      .from(shopWordPressCategories)
      .where(eq(shopWordPressCategories.shopId, shopId));
    expect(none).toEqual([]);

    // A link saved late for the old address (a send still running when it
    // changed) is ignored, then forgotten by the next send.
    await db.insert(shopWordPressCategories).values({
      shopId,
      siteUrl: 'http://my-shop.local',
      wooId: 1,
      categoryId: books,
    });
    const other = await sendPreview();
    expect(other.items[0]).toMatchObject({ path: ['Bücher'], wooId: 1 });
    expect(other.items[0].action).not.toBe('unchanged');
    await http()
      .post(`/shops/${shopId}/wordpress/categories/send`)
      .set('Cookie', cookie)
      .send({ fingerprint: other.fingerprint })
      .expect(200);
    const kept = await db
      .select()
      .from(shopWordPressCategories)
      .where(eq(shopWordPressCategories.shopId, shopId));
    expect(kept.map((l) => l.siteUrl)).toEqual(['http://other.local']);
  });

  it('refuses to send to a real site from here (403), writing nothing', async () => {
    await connect();
    await category('Bücher');
    const woo = wooCategories([]);
    const preview = await sendPreview();
    expect(preview.writeAccess).toBe('off');
    await http()
      .post(`/shops/${shopId}/wordpress/categories/send`)
      .set('Cookie', cookie)
      .send({ fingerprint: preview.fingerprint })
      .expect(403);
    expect(woo.batches).toEqual([]);
  });

  it('stores nothing without SECRETS_KEY (503)', async () => {
    process.env.SECRETS_KEY = '';
    try {
      await http()
        .put(`/shops/${shopId}/wordpress`)
        .set('Cookie', cookie)
        .send({
          url: 'shop.example.ch',
          consumerKey: key,
          consumerSecret: secret,
        })
        .expect(503);
      const rows = await db
        .select()
        .from(shopWordPress)
        .where(eq(shopWordPress.shopId, shopId));
      expect(rows).toEqual([]);
    } finally {
      process.env.SECRETS_KEY = randomBytes(32).toString('base64');
    }
  });
});
