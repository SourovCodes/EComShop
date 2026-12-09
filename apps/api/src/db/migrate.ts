// Applies pending migrations from ./drizzle, then exits. The production
// container runs this before starting the API (see the Dockerfile), so a
// deploy brings the database schema up to date. In development use
// `pnpm db:migrate` (drizzle-kit) instead.
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { connectionConfig } from './connection.js';

const pool = new Pool(connectionConfig());
try {
  // dist/db/migrate.js -> <app>/drizzle
  const migrationsFolder = join(import.meta.dirname, '..', '..', 'drizzle');
  await migrate(drizzle({ client: pool }), { migrationsFolder });
  console.log('Database migrations are up to date');
} finally {
  await pool.end();
}
