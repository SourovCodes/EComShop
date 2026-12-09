import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

// Vitest globalSetup: runs once before all test files. Applying migrations
// here, not in each file, keeps parallel files from racing on a fresh
// database. Without DATABASE_URL the database tests are skipped anyway.
export default async function migrateTestDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: join(import.meta.dirname, '..', 'drizzle'),
    });
  } finally {
    await pool.end();
  }
}
