import { PasswordHasher } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../app.module.js';
import {
  adminUsers,
  customers,
  orders,
  organizations,
  products,
  shops,
} from '../db/schema.js';
import {
  PaymentGateway,
  stripeEnvName,
  type PaymentSessionInput,
  type PaymentState,
} from './payment.gateway.js';

// The whole app against a real PostgreSQL, with emails in memory and a
// stand-in for Stripe that the tests steer.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const password = 'a long test password';
const mails = new InMemoryMailTransport();

class FakePayments extends PaymentGateway {
  sessions = new Map<string, PaymentState & { input: PaymentSessionInput }>();
  expired: string[] = [];
  down = false;
  configured() {
    return true;
  }
  createSession(_: unknown, input: PaymentSessionInput) {
    if (this.down) return Promise.reject(new Error('Stripe is down'));
    const id = `cs_test_${this.sessions.size + 1}_${run}`;
    this.sessions.set(id, { status: 'open', paymentId: null, input });
    return Promise.resolve({ id, url: `https://stripe.test/pay/${id}` });
  }
  state(_: unknown, id: string) {
    const session = this.sessions.get(id);
    if (!session) return Promise.reject(new Error('No such session'));
    return Promise.resolve({
      status: session.status,
      paymentId: session.paymentId,
    });
  }
  expire(_: unknown, id: string) {
    this.expired.push(id);
    return Promise.resolve();
  }
  /** The test's "signature" is `ok`; the body names the session. */
  event(_: unknown, rawBody: Buffer, signature: string) {
    if (signature !== 'ok') return 'invalid' as const;
    const body = JSON.parse(rawBody.toString()) as { session?: string };
    return body.session ? { sessionId: body.session, orderId: null } : null;
  }
  pay(id: string) {
    Object.assign(this.sessions.get(id) ?? {}, {
      status: 'paid',
      paymentId: `pi_${id}`,
    });
  }
}

describe('stripeEnvName', () => {
  it('names a shop’s variables after its short name', () => {
    expect(stripeEnvName('STRIPE_SECRET_KEY', '3ag-education')).toBe(
      'STRIPE_SECRET_KEY_3AG_EDUCATION',
    );
  });
});

describe.skipIf(!url)('Orders (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: NodePgDatabase;
  const payments = new FakePayments();
  let shop = '';
  let adminId = '';
  let adminCookie = '';
  let anna = '';
  let ben = '';
  let location = '';
  const skuA = `ORD-${run}-A`;
  const skuB = `ORD-${run}-B`;

  const http = () => request(app.getHttpServer());
  const base = () => `/storefront/shops/${shop}/account`;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const sessionOf = async (orderId: string) => {
    const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    return row.stripeSessionId ?? '';
  };
  /** Two of A (7.00) and one of B (3.50): 17.50, plus 9.00 shipping. */
  const cart = (total = 2650) => ({
    items: [
      { sku: skuA, quantity: 2 },
      { sku: skuB, quantity: 1 },
    ],
    locationId: location,
    reference: 'Klasse 3b',
    total,
  });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport)
      .useValue(mails)
      .overrideProvider(PaymentGateway)
      .useValue(payments)
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication({ rawBody: true });
    await app.init();
    const [created] = await db
      .insert(shops)
      .values({
        name: `Orders ${run}`,
        type: 'edu',
        key: `orders-${run}`,
        domain: `orders-${run}.example.ch`,
        domainDisplay: `orders-${run}.example.ch`,
        paymentMethods: ['stripe'],
        email: `shop-${run}@shop.test`,
        shippingFee: 900,
        freeShippingFrom: 10000,
      })
      .returning();
    shop = created.id;
    await db.insert(products).values([
      {
        sku: skuA,
        nameEdu: `Würfel ${run}`,
        active: true,
        priceEdu: 700,
        stock: 10,
      },
      {
        sku: skuB,
        nameEdu: `Kreide ${run}`,
        active: true,
        priceEdu: 350,
        stock: 10,
      },
    ]);
    const passwordHash = await module.get(PasswordHasher).hash(password);
    const [admin] = await db
      .insert(adminUsers)
      .values({
        email: `ord-admin-${run}@test.ch`,
        passwordHash,
        role: 'admin',
      })
      .returning();
    adminId = admin.id;
    const signedIn = await http()
      .post('/auth/sign-in')
      .send({ email: admin.email, password })
      .expect(200);
    adminCookie = (
      ([] as string[])
        .concat(signedIn.headers['set-cookie'] ?? [])
        .find((line) => line.startsWith('__Host-sid=')) ?? ''
    ).split(';')[0];

    const registered = await http()
      .post(`${base()}/register`)
      .send({
        organization: {
          name: `Schule ${run}`,
          taxId: '',
          billing: {
            firstName: 'Anna',
            lastName: 'Muster',
            company: '',
            street: 'Schulweg 1',
            street2: '',
            postcode: '4142',
            city: 'Münchenstein',
            country: 'CH',
            phone: '',
            email: `rechnung-${run}@schule.test`,
          },
        },
        user: {
          firstName: 'Anna',
          lastName: 'Muster',
          email: `anna-${run}@schule.test`,
          password,
        },
      })
      .expect(201);
    anna = registered.body.token;
    const locations = await http()
      .get(`${base()}/locations`)
      .set(as(anna))
      .expect(200);
    location = locations.body[0].id;
  });

  afterAll(async () => {
    await db.delete(orders).where(eq(orders.shopId, shop));
    await db.delete(customers).where(eq(customers.shopId, shop));
    await db.delete(organizations).where(eq(organizations.shopId, shop));
    await db.delete(products).where(inArray(products.sku, [skuA, skuB]));
    await db.delete(adminUsers).where(eq(adminUsers.id, adminId));
    await db.delete(shops).where(eq(shops.id, shop));
    await app.close();
    await pool.end();
  });

  it('takes no order from an organization still waiting', async () => {
    await http().post(`${base()}/orders`).send(cart()).expect(401);
    await http()
      .post(`${base()}/orders`)
      .set(as(anna))
      .send(cart())
      .expect(403);
    await db
      .update(organizations)
      .set({ status: 'active' })
      .where(eq(organizations.shopId, shop));
  });

  it('refuses a cart that is something else by now', async () => {
    const send = (body: object) =>
      http().post(`${base()}/orders`).set(as(anna)).send(body);
    // Another total than the customer saw.
    await send(cart(2600)).expect(409);
    // A product that is gone, one out of stock, an unknown address.
    await send({
      ...cart(),
      items: [...cart().items, { sku: `NOPE-${run}`, quantity: 1 }],
    }).expect(409);
    await db.update(products).set({ stock: 0 }).where(eq(products.sku, skuB));
    await send(cart()).expect(409);
    await db.update(products).set({ stock: 10 }).where(eq(products.sku, skuB));
    await send({ ...cart(), locationId: shop }).expect(400);
    // A shop that isn't set to take Stripe: not the cart's fault, so 503.
    await db
      .update(shops)
      .set({ paymentMethods: [] })
      .where(eq(shops.id, shop));
    await send(cart()).expect(503);
    await db
      .update(shops)
      .set({ paymentMethods: ['stripe'] })
      .where(eq(shops.id, shop));
    expect(payments.sessions.size).toBe(0);
  });

  it('places an order, and marks it paid when Stripe says so', async () => {
    mails.clear();
    const placed = await http()
      .post(`${base()}/orders`)
      .set(as(anna))
      .send(cart())
      .expect(201);
    const order = placed.body.order;
    const session = await sessionOf(order.id);
    expect(placed.body.paymentUrl).toBe(`https://stripe.test/pay/${session}`);
    expect(order).toMatchObject({
      status: 'pending',
      organizationName: `Schule ${run}`,
      customerName: 'Anna Muster',
      reference: 'Klasse 3b',
      subtotal: 1750,
      shipping: 900,
      total: 2650,
      pricesIncludeVat: true,
      lines: [
        {
          sku: skuA,
          name: `Würfel ${run}`,
          quantity: 2,
          unitPrice: 700,
          total: 1400,
        },
        { sku: skuB, quantity: 1, unitPrice: 350, total: 350 },
      ],
      delivery: { name: 'Münchenstein', street: 'Schulweg 1' },
      billing: { email: `rechnung-${run}@schule.test` },
    });
    expect(order.number).toBeGreaterThan(100000);
    expect(JSON.stringify(order)).not.toContain('cs_test');
    // Stripe is asked for the products and the shipping, to come back here.
    const asked = payments.sessions.get(session)?.input;
    expect(asked?.lines).toEqual([
      expect.objectContaining({ unitPrice: 700, quantity: 2 }),
      expect.objectContaining({ unitPrice: 350, quantity: 1 }),
      { name: 'Versand', unitPrice: 900, quantity: 1 },
    ]);
    expect(asked?.successUrl).toBe(
      `http://localhost:3000/de/account/orders/${order.id}?paid=1`,
    );
    // Not paid yet: nothing is sent, and reading it changes nothing.
    const waiting = await http()
      .get(`${base()}/orders/${order.id}`)
      .set(as(anna))
      .expect(200);
    expect(waiting.body.status).toBe('pending');
    expect(mails.mails).toHaveLength(0);

    // Only Stripe's signature counts.
    const hook = `/storefront/shops/${shop}/stripe/webhook`;
    await http().post(hook).send({ session }).expect(400);
    await http()
      .post(hook)
      .set('stripe-signature', 'forged')
      .send({ session })
      .expect(400);
    payments.pay(session);
    await http()
      .post(hook)
      .set('stripe-signature', 'ok')
      .send({ session })
      .expect(200);
    const paid = await http()
      .get(`${base()}/orders/${order.id}`)
      .set(as(anna))
      .expect(200);
    expect(paid.body.status).toBe('paid');
    expect(paid.body.paidAt).not.toBeNull();
    const confirmation = mails.assertSent({ to: `anna-${run}@schule.test` });
    expect(confirmation.subject).toContain(String(order.number));
    expect(confirmation.html).toContain('CHF 26.50');
    expect(mails.assertSent({ to: `shop-${run}@shop.test` }).subject).toContain(
      `Schule ${run}`,
    );
    // Told again (Stripe repeats itself): no second email.
    await http()
      .post(hook)
      .set('stripe-signature', 'ok')
      .send({ session })
      .expect(200);
    expect(mails.mails).toHaveLength(2);
  });

  it('notices the payment when the customer comes back first', async () => {
    mails.clear();
    const placed = await http()
      .post(`${base()}/orders`)
      .set(as(anna))
      .send(cart())
      .expect(201);
    payments.pay(await sessionOf(placed.body.order.id));
    const back = await http()
      .get(`${base()}/orders/${placed.body.order.id}`)
      .set(as(anna))
      .expect(200);
    expect(back.body.status).toBe('paid');
    expect(mails.mails).toHaveLength(2);
  });

  it('cancels an order whose payment page ran out, or never opened', async () => {
    const placed = await http()
      .post(`${base()}/orders`)
      .set(as(anna))
      .send(cart())
      .expect(201);
    const session = await sessionOf(placed.body.order.id);
    Object.assign(payments.sessions.get(session) ?? {}, { status: 'expired' });
    await http()
      .post(`/storefront/shops/${shop}/stripe/webhook`)
      .set('stripe-signature', 'ok')
      .send({ session })
      .expect(200);
    const gone = await http()
      .get(`${base()}/orders/${placed.body.order.id}`)
      .set(as(anna))
      .expect(200);
    expect(gone.body.status).toBe('cancelled');
    // Stripe unreachable: 503, and the order isn't left waiting.
    payments.down = true;
    await http()
      .post(`${base()}/orders`)
      .set(as(anna))
      .send(cart())
      .expect(503);
    payments.down = false;
    // Orders never paid aren't in the customer's list.
    const list = await http().get(`${base()}/orders`).set(as(anna)).expect(200);
    expect(list.body.map((o: { status: string }) => o.status)).toEqual([
      'paid',
      'paid',
    ]);
  });

  it('shows a member their own orders, or all with the right', async () => {
    mails.clear();
    const email = `ben-${run}@schule.test`;
    await http()
      .post(`${base()}/invitations`)
      .set(as(anna))
      .send({ email, role: 'member' })
      .expect(201);
    const token =
      /#([A-Za-z0-9_-]{20,})"/.exec(
        mails.assertSent({ to: email }).html ?? '',
      )?.[1] ?? '';
    const accepted = await http()
      .post(`${base()}/invitations/accept`)
      .send({ token, firstName: 'Ben', lastName: 'Beispiel', password })
      .expect(201);
    ben = accepted.body.token;
    const annas = await http()
      .get(`${base()}/orders`)
      .set(as(anna))
      .expect(200);
    let list = await http().get(`${base()}/orders`).set(as(ben)).expect(200);
    expect(list.body).toEqual([]);
    await http()
      .get(`${base()}/orders/${annas.body[0].id}`)
      .set(as(ben))
      .expect(404);
    const members = await http()
      .get(`${base()}/members`)
      .set(as(anna))
      .expect(200);
    const benMember = members.body.find(
      (m: { customer: { email: string } }) => m.customer.email === email,
    );
    await http()
      .put(`${base()}/members/${benMember.id}`)
      .set(as(anna))
      .send({
        role: 'member',
        active: true,
        permissions: { viewOrganizationOrders: true },
        locationIds: [],
      })
      .expect(200);
    list = await http().get(`${base()}/orders`).set(as(ben)).expect(200);
    expect(list.body).toHaveLength(2);
    // Limited to no delivery address: nothing to order to.
    await http().post(`${base()}/orders`).set(as(ben)).send(cart()).expect(400);
  });

  it('lets the shop see, ship and cancel orders', async () => {
    const path = `/shops/${shop}/orders`;
    await http().get(path).expect(401);
    const all = await http().get(path).set('Cookie', adminCookie).expect(200);
    expect(all.body.total).toBe(4);
    const paid = await http()
      .get(`${path}?status=paid&q=${encodeURIComponent(`schule ${run}`)}`)
      .set('Cookie', adminCookie)
      .expect(200);
    expect(paid.body.items).toHaveLength(2);
    const [first, second] = paid.body.items as { id: string; number: number }[];
    const byNumber = await http()
      .get(`${path}?q=${first.number}`)
      .set('Cookie', adminCookie)
      .expect(200);
    expect(byNumber.body.items.map((o: { id: string }) => o.id)).toEqual([
      first.id,
    ]);
    const shipped = await http()
      .put(`${path}/${first.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'shipped' })
      .expect(200);
    expect(shipped.body).toMatchObject({ status: 'shipped' });
    expect(shipped.body.shippedAt).not.toBeNull();
    // Shipped is the end; paid can still be cancelled; "paid" is Stripe's to say.
    for (const status of ['shipped', 'cancelled']) {
      await http()
        .put(`${path}/${first.id}/status`)
        .set('Cookie', adminCookie)
        .send({ status })
        .expect(409);
    }
    await http()
      .put(`${path}/${second.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'paid' })
      .expect(400);
    await http()
      .put(`${path}/${second.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'cancelled' })
      .expect(200);
    // The customer still sees an order that was paid and then cancelled.
    const list = await http().get(`${base()}/orders`).set(as(anna)).expect(200);
    expect(
      list.body.map((o: { status: string }) => o.status).toSorted(),
    ).toEqual(['cancelled', 'shipped']);
    // Cancelling one still waiting closes its payment page.
    const placed = await http()
      .post(`${base()}/orders`)
      .set(as(anna))
      .send(cart())
      .expect(201);
    await http()
      .put(`${path}/${placed.body.order.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'cancelled' })
      .expect(200);
    expect(payments.expired).toContain(await sessionOf(placed.body.order.id));
  });
});
