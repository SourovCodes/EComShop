import { PasswordHasher } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { count, eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../app.module.js';
import {
  adminUserShops,
  adminUsers,
  categories,
  productCategories,
  products,
  shops,
} from '../db/schema.js';

// The whole app against a real PostgreSQL, signed in over HTTP as an admin
// and as a shop manager of shop A (not B).
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const password = 'a long test password';

describe.skipIf(!url)('Who may do what (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: NodePgDatabase;
  const userIds: string[] = [];
  const shopIds: string[] = [];
  const productIds: string[] = [];
  let admin = '';
  let manager = '';
  let managerId = '';
  let shopA = '';
  let shopB = '';

  /** Signs in and answers the session cookie to send. */
  const signIn = async (email: string, pass = password) => {
    const response = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email, password: pass })
      .expect(200);
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((line) => line.startsWith('__Host-sid='));
    return (cookie ?? '').split(';')[0];
  };

  const shopBody = (name: string, kontorShopId: string | null = null) => ({
    name,
    type: 'b2c',
    domain: null,
    kontorShopId,
  });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    const hasher = module.get(PasswordHasher);
    const passwordHash = await hasher.hash(password);
    const [a, m] = await db
      .insert(adminUsers)
      .values([
        { email: `admin-${run}@test.ch`, passwordHash, role: 'admin' },
        { email: `manager-${run}@test.ch`, passwordHash, role: 'shop_manager' },
      ])
      .returning();
    userIds.push(a.id, m.id);
    managerId = m.id;
    admin = await signIn(a.email);
    for (const name of [`A ${run}`, `B ${run}`]) {
      const shop = await request(app.getHttpServer())
        .post('/shops')
        .set('Cookie', admin)
        .send(shopBody(name, name.startsWith('A') ? 'kontor-a' : null))
        .expect(201);
      shopIds.push(shop.body.id);
    }
    [shopA, shopB] = shopIds;
    await db.insert(adminUserShops).values({ userId: m.id, shopId: shopA });
    manager = await signIn(m.email);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productCategories)
        .where(inArray(productCategories.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    await db.delete(adminUsers).where(inArray(adminUsers.id, userIds));
    if (shopIds.length) {
      await db
        .delete(adminUserShops)
        .where(inArray(adminUserShops.shopId, shopIds));
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await app.close();
    await pool.end();
  });

  it('tells each who they are', async () => {
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', manager)
      .expect(200);
    expect(me.body).toMatchObject({ role: 'shop_manager', shopIds: [shopA] });
    const boss = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', admin)
      .expect(200);
    expect(boss.body).toMatchObject({ role: 'admin', shopIds: [] });
  });

  it('shows a shop manager only their shops', async () => {
    const list = await request(app.getHttpServer())
      .get(`/shops?q=${run}`)
      .set('Cookie', manager)
      .expect(200);
    expect(list.body.items.map((s: { id: string }) => s.id)).toEqual([shopA]);
    const all = await request(app.getHttpServer())
      .get(`/shops?q=${run}`)
      .set('Cookie', admin);
    expect(all.body.total).toBe(2);
    await request(app.getHttpServer())
      .get(`/shops/${shopA}`)
      .set('Cookie', manager)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/shops/${shopB}`)
      .set('Cookie', manager)
      .expect(403);
    await request(app.getHttpServer())
      .post('/shops')
      .set('Cookie', manager)
      .send(shopBody(`C ${run}`))
      .expect(403);
  });

  it('lets a shop manager edit their shop, but not its Kontor shop', async () => {
    await request(app.getHttpServer())
      .put(`/shops/${shopA}`)
      .set('Cookie', manager)
      .send(shopBody(`A ${run} renamed`, 'KONTOR-A'))
      .expect(200);
    await request(app.getHttpServer())
      .put(`/shops/${shopA}`)
      .set('Cookie', manager)
      .send(shopBody(`A ${run}`, 'other'))
      .expect(403);
    await request(app.getHttpServer())
      .put(`/shops/${shopB}`)
      .set('Cookie', manager)
      .send(shopBody(`B ${run}`))
      .expect(403);
  });

  it('keeps everything else admins only, products readable', async () => {
    await request(app.getHttpServer())
      .get(`/shops/${shopA}/categories`)
      .set('Cookie', manager)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/shops/${shopB}/categories`)
      .set('Cookie', manager)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/shops/${shopB}/kontor/categories`)
      .set('Cookie', manager)
      .expect(403);
    await request(app.getHttpServer())
      .get('/products')
      .set('Cookie', manager)
      .expect(200);
    await request(app.getHttpServer())
      .get('/manufacturers')
      .set('Cookie', manager)
      .expect(200);
    for (const path of [
      '/admin-users',
      '/kontor/products/runs',
      '/kontor/settings',
      '/kontor/manufacturers',
    ]) {
      await request(app.getHttpServer())
        .get(path)
        .set('Cookie', manager)
        .expect(403);
    }
    await request(app.getHttpServer())
      .post('/products')
      .set('Cookie', manager)
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .get('/admin-users')
      .set('Cookie', admin)
      .expect(200);
  });

  it('lets a shop manager change only their shops’ links of a product', async () => {
    const category = async (shopId: string, name: string) =>
      (
        await request(app.getHttpServer())
          .post(`/shops/${shopId}/categories`)
          .set('Cookie', admin)
          .send({
            name,
            slug: name.toLowerCase(),
            parentId: null,
            active: true,
          })
          .expect(201)
      ).body.id as string;
    const a1 = await category(shopA, 'A1');
    const a2 = await category(shopA, 'A2');
    const b1 = await category(shopB, 'B1');
    const product = await request(app.getHttpServer())
      .post('/products')
      .set('Cookie', admin)
      .send({
        sku: `ACCESS-${run}`,
        name: { b2c: 'Access test', b2b: '', edu: '' },
        shortDescription: { b2c: '', b2b: '', edu: '' },
        longDescription: { b2c: '', b2b: '', edu: '' },
        prices: { b2c: null, b2b: null, edu: null },
        stock: 0,
        active: false,
        categoryIds: [a1, b1],
        manufacturerId: null,
        ean: '',
        mpn: '',
        minQuantity: null,
        quantityStep: null,
      })
      .expect(201);
    productIds.push(product.body.id);

    // B1 isn't theirs: asking to drop it (and adding it) changes nothing there.
    const saved = await request(app.getHttpServer())
      .put(`/products/${product.body.id}/categories`)
      .set('Cookie', manager)
      .send({ categoryIds: [a2] })
      .expect(200);
    expect(saved.body.categoryIds).toEqual([a2, b1].toSorted());
    await request(app.getHttpServer())
      .put(`/products/${product.body.id}`)
      .set('Cookie', manager)
      .send({})
      .expect(403);
  });

  it('lets admins translate products, and managers their shops’ categories', async () => {
    const texts = { b2c: '', b2b: '', edu: '' };
    const product = await request(app.getHttpServer())
      .post('/products')
      .set('Cookie', admin)
      .send({
        sku: `ACCESS-TR-${run}`,
        name: { ...texts, b2c: 'Ball' },
        shortDescription: texts,
        longDescription: texts,
        prices: { b2c: 500, b2b: null, edu: null },
        stock: 1,
        active: true,
        categoryIds: [],
      })
      .expect(201);
    productIds.push(product.body.id);
    const french = {
      name: { ...texts, b2c: ' Ballon ' },
      shortDescription: texts,
      longDescription: { ...texts, b2c: '<p>Rond<script>x</script></p>' },
    };
    const path = `/products/${product.body.id}/translations`;
    await request(app.getHttpServer())
      .put(`${path}/fr`)
      .set('Cookie', manager)
      .send(french)
      .expect(403);
    const saved = await request(app.getHttpServer())
      .put(`${path}/fr`)
      .set('Cookie', admin)
      .send(french)
      .expect(200);
    expect(saved.body.name.b2c).toBe('Ballon');
    expect(saved.body.longDescription.b2c).toBe('<p>Rond</p>');
    // German is the product itself, not a translation.
    await request(app.getHttpServer())
      .put(`${path}/de`)
      .set('Cookie', admin)
      .send(french)
      .expect(400);
    const read = await request(app.getHttpServer())
      .get(path)
      .set('Cookie', manager)
      .expect(200);
    expect(read.body.fr.name.b2c).toBe('Ballon');
    expect(read.body.it.name.b2c).toBe('');

    // The storefront, signed out.
    const storefront = `/storefront/shops/${shopA}/products`;
    const shown = await request(app.getHttpServer())
      .get(`${storefront}/${product.body.id}?lang=fr`)
      .expect(200);
    expect(shown.body.name).toBe('Ballon');
    const german = await request(app.getHttpServer())
      .get(`${storefront}/${product.body.id}`)
      .expect(200);
    expect(german.body.name).toBe('Ball');
    await request(app.getHttpServer())
      .get(`${storefront}?lang=fr&limit=1`)
      .expect(200);
    await request(app.getHttpServer()).get(`${storefront}?lang=es`).expect(400);

    const category = async (shopId: string) =>
      (
        await request(app.getHttpServer())
          .post(`/shops/${shopId}/categories`)
          .set('Cookie', admin)
          .send({ name: 'Bälle', slug: 'baelle', parentId: null, active: true })
          .expect(201)
      ).body.id as string;
    const mine = await category(shopA);
    const theirs = await category(shopB);
    await request(app.getHttpServer())
      .put(`/shops/${shopA}/categories/${mine}/translations/it`)
      .set('Cookie', manager)
      .send({ name: 'Palle' })
      .expect(200);
    const names = await request(app.getHttpServer())
      .get(`/shops/${shopA}/categories/${mine}/translations`)
      .set('Cookie', manager)
      .expect(200);
    expect(names.body).toEqual({
      fr: { name: '' },
      it: { name: 'Palle' },
      en: { name: '' },
    });
    await request(app.getHttpServer())
      .put(`/shops/${shopB}/categories/${theirs}/translations/it`)
      .set('Cookie', manager)
      .send({ name: 'Palle' })
      .expect(403);
    // Another shop's category under their own shop's address.
    await request(app.getHttpServer())
      .put(`/shops/${shopA}/categories/${theirs}/translations/it`)
      .set('Cookie', manager)
      .send({ name: 'Palle' })
      .expect(404);
  });

  it('manages users, never leaving none or removing yourself', async () => {
    const created = await request(app.getHttpServer())
      .post('/admin-users')
      .set('Cookie', admin)
      .send({
        email: `new-${run}@test.ch`,
        name: '  Nina Muster ',
        role: 'shop_manager',
        shopIds: [shopB],
        password,
      })
      .expect(201);
    userIds.push(created.body.id);
    expect(created.body).toMatchObject({
      name: 'Nina Muster',
      role: 'shop_manager',
      shopIds: [shopB],
    });
    await request(app.getHttpServer())
      .post('/admin-users')
      .set('Cookie', admin)
      .send({
        email: `new-${run}@test.ch`,
        role: 'admin',
        shopIds: [],
        password,
      })
      .expect(409);
    await request(app.getHttpServer())
      .post('/admin-users')
      .set('Cookie', admin)
      .send({
        email: `none-${run}@test.ch`,
        role: 'shop_manager',
        shopIds: [],
        password,
      })
      .expect(400);

    const [self] = userIds;
    await request(app.getHttpServer())
      .delete(`/admin-users/${self}`)
      .set('Cookie', admin)
      .expect(409);
    await request(app.getHttpServer())
      .put(`/admin-users/${self}`)
      .set('Cookie', admin)
      .send({
        email: `admin-${run}@test.ch`,
        role: 'shop_manager',
        shopIds: [shopA],
      })
      .expect(409);

    // The last admin can't lose the role, even to another admin's edit.
    const [{ value: admins }] = await db
      .select({ value: count() })
      .from(adminUsers)
      .where(eq(adminUsers.role, 'admin'));
    if (admins === 1) {
      const other = await request(app.getHttpServer())
        .post('/admin-users')
        .set('Cookie', admin)
        .send({
          email: `second-${run}@test.ch`,
          role: 'admin',
          shopIds: [],
          password,
        })
        .expect(201);
      userIds.push(other.body.id);
      const second = await signIn(`second-${run}@test.ch`);
      await request(app.getHttpServer())
        .delete(`/admin-users/${other.body.id}`)
        .set('Cookie', admin)
        .expect(204);
      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', second)
        .expect(401);
      await request(app.getHttpServer())
        .put(`/admin-users/${self}`)
        .set('Cookie', admin)
        .send({ email: `admin-${run}@test.ch`, role: 'admin', shopIds: [] })
        .expect(200);
    }

    // Moving the manager to shop B applies on their next request.
    await request(app.getHttpServer())
      .put(`/admin-users/${managerId}`)
      .set('Cookie', admin)
      .send({
        email: `manager-${run}@test.ch`,
        role: 'shop_manager',
        shopIds: [shopB],
      })
      .expect(200);
    await request(app.getHttpServer())
      .get(`/shops/${shopA}`)
      .set('Cookie', manager)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/shops/${shopB}`)
      .set('Cookie', manager)
      .expect(200);
    await request(app.getHttpServer())
      .put(`/admin-users/${managerId}`)
      .set('Cookie', admin)
      .send({
        email: `manager-${run}@test.ch`,
        role: 'shop_manager',
        shopIds: [shopA],
      })
      .expect(200);
  });

  it('changes your own name, and nothing else', async () => {
    const saved = await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', manager)
      .send({ name: '  Max Muster ', role: 'admin' })
      .expect(200);
    expect(saved.body).toMatchObject({
      name: 'Max Muster',
      role: 'shop_manager',
    });
    await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', manager)
      .send({ name: 'x'.repeat(101) })
      .expect(400);
    // A shop manager can't change their email; sending it unchanged is fine.
    await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', manager)
      .send({ name: 'Max Muster', email: `other-${run}@test.ch` })
      .expect(403);
    await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', manager)
      .send({ name: 'Max Muster', email: ` MANAGER-${run}@test.ch ` })
      .expect(200);

    // An admin can change their own email, not to a taken one.
    await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', admin)
      .send({ name: '', email: `manager-${run}@test.ch` })
      .expect(409);
    const moved = await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', admin)
      .send({ name: '', email: `Moved-${run}@test.ch` })
      .expect(200);
    expect(moved.body.email).toBe(`moved-${run}@test.ch`);
    await request(app.getHttpServer())
      .put('/auth/profile')
      .set('Cookie', admin)
      .send({ name: '', email: `admin-${run}@test.ch` })
      .expect(200);
    await request(app.getHttpServer())
      .put('/auth/profile')
      .send({ name: 'Nobody' })
      .expect(401);
  });

  it('changes your own password and signs out your other sessions', async () => {
    const other = await signIn(`manager-${run}@test.ch`);
    await request(app.getHttpServer())
      .put('/auth/password')
      .set('Cookie', manager)
      .send({ currentPassword: 'wrong', newPassword: 'another long password' })
      .expect(400);
    const changed = await request(app.getHttpServer())
      .put('/auth/password')
      .set('Cookie', manager)
      .send({ currentPassword: password, newPassword: 'another long password' })
      .expect(204);
    // The last cookie set: the new session (an earlier one may clear it).
    const fresh = ([] as string[])
      .concat(changed.headers['set-cookie'] ?? [])
      .findLast((line) => line.startsWith('__Host-sid='));
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', other)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', (fresh ?? '').split(';')[0])
      .expect(200);
    manager = await signIn(`manager-${run}@test.ch`, 'another long password');
  });

  it('signs a removed user out', async () => {
    await request(app.getHttpServer())
      .delete(`/admin-users/${managerId}`)
      .set('Cookie', admin)
      .expect(204);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', manager)
      .expect(401);
  });
});
