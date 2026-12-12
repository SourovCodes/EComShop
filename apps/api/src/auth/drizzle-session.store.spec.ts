import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { adminUsers } from '../db/schema.js';
import { DrizzleSessionStore } from './drizzle-session.store.js';

// Needs a real PostgreSQL: runs when DATABASE_URL is set, e.g.
//   docker compose -f docker-compose.dev.yml up -d
//   DATABASE_URL=postgres://ecomshop:ecomshop@127.0.0.1:5432/ecomshop pnpm test
const url = process.env.DATABASE_URL;

describe.skipIf(!url)('DrizzleSessionStore (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
  });

  afterAll(async () => {
    await pool.end();
  });

  // Registration is the module's business; here the store stands alone.
  const store = () =>
    new DrizzleSessionStore(db, {
      registerSource: () => {},
    } as unknown as AuthenticationStorage);

  // The package's own cases for a SessionStore, including races.
  it.each(
    authenticationStoreContract(() => ({ sessions: store() }), {
      contracts: ['sessions'],
      concurrent: true,
    }),
  )('$name', async (testCase) => {
    await expect(testCase.run()).resolves.toBeUndefined();
  });

  it('reads the admin with the session, and nothing for a deleted admin', async () => {
    const sessions = store();
    const [admin] = await db
      .insert(adminUsers)
      .values({ email: `store-${Date.now()}@test.ch`, passwordHash: 'x' })
      .returning();
    const now = new Date();
    const record = {
      id: `s-${Date.now()}`,
      userId: admin.id,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      lastActiveAt: now,
    };
    await sessions.createSession(record);

    expect((await sessions.getSession(record.id))?.extra).toEqual({
      user: {
        id: admin.id,
        email: admin.email,
        name: '',
        role: 'admin',
        shopIds: [],
      },
    });

    await db.delete(adminUsers).where(eq(adminUsers.id, admin.id));
    expect((await sessions.getSession(record.id))?.extra).toEqual({
      user: undefined,
    });
    await sessions.deleteSession(record.id);
  });
});
