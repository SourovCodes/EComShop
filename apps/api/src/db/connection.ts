import type { PoolConfig } from 'pg';

/**
 * The local database from docker-compose.dev.yml (see .env.example). By IP:
 * Docker publishes it on 127.0.0.1 only, and `localhost` may reach another
 * Postgres on the Mac listening on ::1 (DBngin, Homebrew) first.
 */
export const DEV_DATABASE_URL =
  'postgres://ecomshop:ecomshop@127.0.0.1:5432/ecomshop';

/**
 * Connection settings for the API and the migration script.
 *
 * Production must set DATABASE_URL. Elsewhere it falls back to the local
 * dev database, so `pnpm dev` starts without an .env file (the database
 * only has to be running once something queries it).
 *
 * The password may be left out of the URL and given as PGPASSWORD, which
 * docker-compose.yml does so it can contain any characters.
 */
export function connectionConfig(
  env: Record<string, string | undefined> = process.env,
): PoolConfig {
  const url = env.DATABASE_URL;
  if (!url && env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL must be set in production');
  }
  return {
    connectionString: url || DEV_DATABASE_URL,
    // Fail fast instead of waiting forever for an unreachable database.
    connectionTimeoutMillis: 3000,
    // Room for the Kontor sync's image step (12 products at once) besides
    // the run's own writes and admin requests (node-postgres' default: 10).
    max: 20,
  };
}
