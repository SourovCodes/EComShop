import { PasswordHasher } from '@nestjs/authentication';
import type { INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../app.module.js';
import {
  adminUserShops,
  adminUsers,
  customers,
  organizations,
  shops,
} from '../db/schema.js';

// The whole app against a real PostgreSQL, as a shop's storefront would
// call it, with the emails kept in memory.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const password = 'a long test password';
const mails = new InMemoryMailTransport();

const address = {
  firstName: 'Anna',
  lastName: 'Muster',
  company: '',
  street: 'Schulweg 1',
  street2: '',
  postcode: '4142',
  city: 'Münchenstein',
  country: 'CH',
  phone: '',
};
const registration = (email: string, name = `Schule ${run}`) => ({
  organization: {
    name,
    taxId: '',
    billing: { ...address, email: `rechnung-${run}@schule.test` },
  },
  user: { firstName: 'Anna', lastName: 'Muster', email, password },
});

describe.skipIf(!url)('Customer accounts (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: NodePgDatabase;
  const shopIds: string[] = [];
  const userIds: string[] = [];
  let shop = '';
  let otherShop = '';
  let adminCookie = '';
  let managerCookie = '';
  /** The organization's admin and, later, an invited member. */
  let anna = '';
  let ben = '';
  let organizationId = '';

  const http = () => request(app.getHttpServer());
  const base = (shopId = shop) => `/storefront/shops/${shopId}/account`;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const linkToken = (html: string | undefined) =>
    /#([A-Za-z0-9_-]{20,})"/.exec(html ?? '')?.[1] ?? '';
  const adminSignIn = async (email: string) => {
    const response = await http()
      .post('/auth/sign-in')
      .send({ email, password })
      .expect(200);
    const cookie = ([] as string[])
      .concat(response.headers['set-cookie'] ?? [])
      .find((line) => line.startsWith('__Host-sid='));
    return (cookie ?? '').split(';')[0];
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailTransport)
      .useValue(mails)
      // Sign-in's limits are tested with the admin's sign-in.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.init();
    const created = await db
      .insert(shops)
      .values(
        ['A', 'B'].map((n) => ({
          name: `Accounts ${n} ${run}`,
          type: 'edu' as const,
          domain: `accounts-${n.toLowerCase()}-${run}.example.ch`,
          domainDisplay: `accounts-${n.toLowerCase()}-${run}.example.ch`,
          paymentMethods: ['invoice' as const],
          email: `shop-${n.toLowerCase()}-${run}@shop.test`,
        })),
      )
      .returning();
    shopIds.push(...created.map((row) => row.id));
    [shop, otherShop] = shopIds;
    const passwordHash = await module.get(PasswordHasher).hash(password);
    const [a, m] = await db
      .insert(adminUsers)
      .values([
        { email: `acc-admin-${run}@test.ch`, passwordHash, role: 'admin' },
        {
          email: `acc-manager-${run}@test.ch`,
          passwordHash,
          role: 'shop_manager',
        },
      ])
      .returning();
    userIds.push(a.id, m.id);
    // The manager has the other shop, not this one.
    await db.insert(adminUserShops).values({ userId: m.id, shopId: otherShop });
    adminCookie = await adminSignIn(a.email);
    managerCookie = await adminSignIn(m.email);
  });

  afterAll(async () => {
    await db.delete(customers).where(inArray(customers.shopId, shopIds));
    await db
      .delete(organizations)
      .where(inArray(organizations.shopId, shopIds));
    await db
      .delete(adminUserShops)
      .where(inArray(adminUserShops.userId, userIds));
    await db.delete(adminUsers).where(inArray(adminUsers.id, userIds));
    await db.delete(shops).where(inArray(shops.id, shopIds));
    await app.close();
    await pool.end();
  });

  it('registers an organization that waits for approval', async () => {
    mails.clear();
    const email = `anna-${run}@schule.test`;
    const response = await http()
      .post(`${base()}/register`)
      .send(registration(` Anna-${run}@Schule.test`))
      .expect(201);
    anna = response.body.token;
    organizationId = response.body.account.organization.id;
    expect(response.body.account).toMatchObject({
      customer: { email, firstName: 'Anna' },
      organization: { status: 'pending', name: `Schule ${run}` },
      role: 'admin',
      canOrder: false,
    });
    expect(response.body.account.permissions).toContain('manageMembers');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
    // The customer and the shop are told.
    expect(mails.assertSent({ to: email }).subject).toContain('Registrierung');
    expect(
      mails.assertSent({ to: `shop-a-${run}@shop.test` }).subject,
    ).toContain(`Schule ${run}`);
    // The billing address is the first delivery address, the default.
    const locations = await http()
      .get(`${base()}/locations`)
      .set(as(anna))
      .expect(200);
    expect(locations.body).toMatchObject([
      { name: 'Münchenstein', isDefault: true, street: 'Schulweg 1' },
    ]);
    expect(locations.body[0]).not.toHaveProperty('email');
  });

  it('refuses an email twice in a shop, but takes it in another', async () => {
    const body = registration(`anna-${run}@schule.test`, 'Zweite');
    await http().post(`${base()}/register`).send(body).expect(409);
    await http()
      .post(`${base(otherShop)}/register`)
      .send(body)
      .expect(201);
    await http()
      .post(`${base()}/register`)
      .send({ ...body, user: { ...body.user, password: 'short' } })
      .expect(400);
  });

  it('signs in only with the right password, in the right shop', async () => {
    const email = `anna-${run}@schule.test`;
    await http()
      .post(`${base()}/sign-in`)
      .send({ email, password: 'wrong password' })
      .expect(401);
    await http()
      .post(`${base()}/sign-in`)
      .send({ email: `nobody-${run}@schule.test`, password })
      .expect(401);
    const response = await http()
      .post(`${base()}/sign-in`)
      .send({ email, password })
      .expect(200);
    await http().get(`${base()}/me`).set(as(response.body.token)).expect(200);
    // A session is for its own shop; no token, a made-up one: 401.
    await http()
      .get(`${base(otherShop)}/me`)
      .set(as(response.body.token))
      .expect(401);
    await http().get(`${base()}/me`).expect(401);
    await http()
      .get(`${base()}/me`)
      .set(as('x'.repeat(43)))
      .expect(401);
    await http()
      .post(`${base()}/sign-out`)
      .set(as(response.body.token))
      .expect(204);
    await http().get(`${base()}/me`).set(as(response.body.token)).expect(401);
  });

  it('lets the shop approve it; other shops’ managers can’t', async () => {
    const path = `/shops/${shop}/organizations`;
    await http().get(path).expect(401);
    await http().get(path).set('Cookie', managerCookie).expect(403);
    await http()
      .put(`${path}/${organizationId}/status`)
      .set('Cookie', managerCookie)
      .send({ status: 'active' })
      .expect(403);
    const list = await http()
      .get(`${path}?status=pending&q=${run}`)
      .set('Cookie', adminCookie)
      .expect(200);
    expect(list.body.items).toMatchObject([
      { id: organizationId, memberCount: 1 },
    ]);
    // Not found through another shop's address.
    await http()
      .get(`/shops/${otherShop}/organizations/${organizationId}`)
      .set('Cookie', adminCookie)
      .expect(404);
    mails.clear();
    const detail = await http()
      .put(`${path}/${organizationId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'active' })
      .expect(200);
    expect(detail.body).toMatchObject({
      status: 'active',
      members: [{ role: 'admin', customer: { firstName: 'Anna' } }],
      locations: [{ isDefault: true }],
      invitations: [],
    });
    expect(
      mails.assertSent({ to: `anna-${run}@schule.test` }).subject,
    ).toContain('freigeschaltet');
    const me = await http().get(`${base()}/me`).set(as(anna)).expect(200);
    expect(me.body.canOrder).toBe(true);
    // Saying it again sends nothing.
    mails.clear();
    await http()
      .put(`${path}/${organizationId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'active' })
      .expect(200);
    expect(mails.mails).toHaveLength(0);
  });

  it('invites a member by email, who joins with the link', async () => {
    mails.clear();
    const email = `ben-${run}@schule.test`;
    const invited = await http()
      .post(`${base()}/invitations`)
      .set(as(anna))
      .send({ email, role: 'member' })
      .expect(201);
    expect(invited.body).toMatchObject({ email, sent: true, expired: false });
    await http()
      .post(`${base()}/invitations`)
      .set(as(anna))
      .send({ email, role: 'member' })
      .expect(409);
    const first = linkToken(mails.assertSent({ to: email }).html);
    expect(first).not.toBe('');
    // Sent again: a new link, the first stops working.
    mails.clear();
    await http()
      .post(`${base()}/invitations/${invited.body.id}/resend`)
      .set(as(anna))
      .expect(200);
    const token = linkToken(mails.assertSent({ to: email }).html);
    await http()
      .post(`${base()}/invitations/preview`)
      .send({ token: first })
      .expect(404);
    const preview = await http()
      .post(`${base()}/invitations/preview`)
      .send({ token })
      .expect(200);
    expect(preview.body).toEqual({
      organizationName: `Schule ${run}`,
      email,
      role: 'member',
    });
    // Not through another shop.
    await http()
      .post(`${base(otherShop)}/invitations/preview`)
      .send({ token })
      .expect(404);
    const accepted = await http()
      .post(`${base()}/invitations/accept`)
      .send({ token, firstName: 'Ben', lastName: 'Beispiel', password })
      .expect(201);
    ben = accepted.body.token;
    expect(accepted.body.account).toMatchObject({
      customer: { email },
      role: 'member',
      permissions: ['placeOrders'],
      canOrder: true,
    });
    // Once only.
    await http()
      .post(`${base()}/invitations/accept`)
      .send({ token, firstName: 'Ben', lastName: 'Beispiel', password })
      .expect(404);
    const open = await http()
      .get(`${base()}/invitations`)
      .set(as(anna))
      .expect(200);
    expect(open.body).toEqual([]);
  });

  it('keeps a plain member out of what they may not do', async () => {
    await http().get(`${base()}/members`).set(as(ben)).expect(403);
    await http().get(`${base()}/invitations`).set(as(ben)).expect(403);
    await http()
      .post(`${base()}/invitations`)
      .set(as(ben))
      .send({ email: `x-${run}@schule.test`, role: 'member' })
      .expect(403);
    await http()
      .post(`${base()}/locations`)
      .set(as(ben))
      .send({ ...address, name: 'Neu', isDefault: false })
      .expect(403);
    const me = await http().get(`${base()}/me`).set(as(ben)).expect(200);
    const organization = me.body.organization;
    // Sending it back unchanged is fine; a change is not.
    const unchanged = {
      name: organization.name,
      taxId: organization.taxId,
      billing: organization.billing,
    };
    await http()
      .put(`${base()}/organization`)
      .set(as(ben))
      .send(unchanged)
      .expect(200);
    await http()
      .put(`${base()}/organization`)
      .set(as(ben))
      .send({ ...unchanged, name: 'Andere' })
      .expect(403);
    await http()
      .put(`${base()}/organization`)
      .set(as(ben))
      .send({
        ...unchanged,
        billing: { ...organization.billing, city: 'Basel' },
      })
      .expect(403);
    const changed = await http()
      .put(`${base()}/organization`)
      .set(as(anna))
      .send({ ...unchanged, taxId: 'CHE-123.456.789' })
      .expect(200);
    expect(changed.body.taxId).toBe('CHE-123.456.789');
  });

  it('manages delivery addresses with one default', async () => {
    const second = await http()
      .post(`${base()}/locations`)
      .set(as(anna))
      .send({
        ...address,
        name: 'Turnhalle',
        street: 'Sportweg 2',
        isDefault: true,
      })
      .expect(201);
    let list = await http()
      .get(`${base()}/locations`)
      .set(as(anna))
      .expect(200);
    expect(list.body.map((l: { name: string }) => l.name)).toEqual([
      'Turnhalle',
      'Münchenstein',
    ]);
    expect(list.body.map((l: { isDefault: boolean }) => l.isDefault)).toEqual([
      true,
      false,
    ]);
    const first = list.body[1].id as string;
    // The default can't be switched off, only given to another.
    const kept = await http()
      .put(`${base()}/locations/${second.body.id}`)
      .set(as(anna))
      .send({ ...address, name: 'Turnhalle', isDefault: false })
      .expect(200);
    expect(kept.body.isDefault).toBe(true);

    // Ben is limited to the first address.
    const members = await http()
      .get(`${base()}/members`)
      .set(as(anna))
      .expect(200);
    const benMember = members.body.find(
      (m: { customer: { firstName: string } }) =>
        m.customer.firstName === 'Ben',
    );
    const limit = {
      role: 'member',
      active: true,
      permissions: {},
      locationIds: [first],
    };
    await http()
      .put(`${base()}/members/${benMember.id}`)
      .set(as(anna))
      .send({ ...limit, locationIds: [organizationId] })
      .expect(400);
    await http()
      .put(`${base()}/members/${benMember.id}`)
      .set(as(anna))
      .send(limit)
      .expect(200);
    list = await http().get(`${base()}/locations`).set(as(ben)).expect(200);
    expect(list.body.map((l: { id: string }) => l.id)).toEqual([first]);

    // Deleting the default hands it on; deleting Ben's leaves him none.
    await http()
      .delete(`${base()}/locations/${second.body.id}`)
      .set(as(anna))
      .expect(204);
    list = await http().get(`${base()}/locations`).set(as(anna)).expect(200);
    expect(list.body).toMatchObject([{ id: first, isDefault: true }]);
    const third = await http()
      .post(`${base()}/locations`)
      .set(as(anna))
      .send({ ...address, name: 'Lager', isDefault: false })
      .expect(201);
    await http()
      .delete(`${base()}/locations/${first}`)
      .set(as(anna))
      .expect(204);
    list = await http().get(`${base()}/locations`).set(as(ben)).expect(200);
    expect(list.body).toEqual([]);
    list = await http().get(`${base()}/locations`).set(as(anna)).expect(200);
    expect(list.body).toMatchObject([{ id: third.body.id, isDefault: true }]);
    await http()
      .delete(`${base()}/locations/${first}`)
      .set(as(anna))
      .expect(404);
  });

  it('changes members’ rights, but never leaves nobody to manage', async () => {
    const members = await http()
      .get(`${base()}/members`)
      .set(as(anna))
      .expect(200);
    const of = (name: string) =>
      members.body.find(
        (m: { customer: { firstName: string } }) =>
          m.customer.firstName === name,
      ).id as string;
    const admin = {
      role: 'admin',
      active: true,
      permissions: {},
      locationIds: null,
    };
    for (const change of [
      { role: 'member' },
      { active: false },
      { permissions: { manageMembers: false } },
    ]) {
      await http()
        .put(`${base()}/members/${of('Anna')}`)
        .set(as(anna))
        .send({ ...admin, ...change })
        .expect(409);
    }
    await http()
      .delete(`${base()}/members/${of('Anna')}`)
      .set(as(anna))
      .expect(409);
    // One extra right for Ben, on top of a member's.
    const updated = await http()
      .put(`${base()}/members/${of('Ben')}`)
      .set(as(anna))
      .send({
        role: 'member',
        active: true,
        permissions: { viewOrganizationOrders: true },
        locationIds: null,
      })
      .expect(200);
    expect(updated.body.permissions).toEqual([
      'viewOrganizationOrders',
      'placeOrders',
    ]);
    // Inactive: signed in, but nothing of the organization.
    await http()
      .put(`${base()}/members/${of('Ben')}`)
      .set(as(anna))
      .send({
        role: 'admin',
        active: false,
        permissions: {},
        locationIds: null,
      })
      .expect(200);
    const me = await http().get(`${base()}/me`).set(as(ben)).expect(200);
    expect(me.body).toMatchObject({ permissions: [], canOrder: false });
    await http().get(`${base()}/members`).set(as(ben)).expect(403);
    // Removed: the account and its sessions are gone.
    await http()
      .delete(`${base()}/members/${of('Ben')}`)
      .set(as(anna))
      .expect(204);
    await http().get(`${base()}/me`).set(as(ben)).expect(401);
  });

  it('takes an invitation back', async () => {
    mails.clear();
    const email = `carla-${run}@schule.test`;
    const invited = await http()
      .post(`${base()}/invitations`)
      .set(as(anna))
      .send({ email, role: 'admin' })
      .expect(201);
    const token = linkToken(mails.assertSent({ to: email }).html);
    await http()
      .delete(`${base()}/invitations/${invited.body.id}`)
      .set(as(anna))
      .expect(204);
    await http()
      .post(`${base()}/invitations/preview`)
      .send({ token })
      .expect(404);
    await http()
      .post(`${base()}/invitations/${invited.body.id}/resend`)
      .set(as(anna))
      .expect(404);
  });

  it('changes and resets a password', async () => {
    const email = `anna-${run}@schule.test`;
    const other = await http()
      .post(`${base()}/sign-in`)
      .send({ email, password })
      .expect(200);
    await http()
      .put(`${base()}/password`)
      .set(as(anna))
      .send({
        currentPassword: 'not it at all',
        newPassword: 'another long one',
      })
      .expect(400);
    await http()
      .put(`${base()}/password`)
      .set(as(anna))
      .send({ currentPassword: password, newPassword: 'another long one' })
      .expect(204);
    // This session stays, the others end.
    await http().get(`${base()}/me`).set(as(anna)).expect(200);
    await http().get(`${base()}/me`).set(as(other.body.token)).expect(401);

    mails.clear();
    await http()
      .post(`${base()}/password/forgot`)
      .send({ email: `nobody-${run}@schule.test` })
      .expect(204);
    expect(mails.mails).toHaveLength(0);
    await http().post(`${base()}/password/forgot`).send({ email }).expect(204);
    const token = linkToken(mails.assertSent({ to: email }).html);
    await http()
      .post(`${base(otherShop)}/password/reset`)
      .send({ token, password: 'the third long one' })
      .expect(400);
    await http()
      .post(`${base()}/password/reset`)
      .send({ token, password: 'the third long one' })
      .expect(204);
    await http()
      .post(`${base()}/password/reset`)
      .send({ token, password: 'a fourth long one' })
      .expect(400);
    await http().get(`${base()}/me`).set(as(anna)).expect(401);
    await http()
      .post(`${base()}/sign-in`)
      .send({ email, password: 'the third long one' })
      .expect(200);
  });

  it('tells a rejected organization, which then can’t order', async () => {
    mails.clear();
    await http()
      .put(`/shops/${shop}/organizations/${organizationId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'rejected' })
      .expect(200);
    expect(mails.assertSent({ to: `anna-${run}@schule.test` }).html).toContain(
      'nicht',
    );
    const signedIn = await http()
      .post(`${base()}/sign-in`)
      .send({
        email: `anna-${run}@schule.test`,
        password: 'the third long one',
      })
      .expect(200);
    expect(signedIn.body.account.canOrder).toBe(false);
    await http()
      .post(`${base()}/invitations`)
      .set(as(signedIn.body.token))
      .send({ email: `dora-${run}@schule.test`, role: 'member' })
      .expect(403);
  });
});
