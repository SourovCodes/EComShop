import { defineConfig } from 'drizzle-kit';
import { DEV_DATABASE_URL } from './src/db/connection.js';

// Uses DATABASE_URL from the environment or apps/api/.env, else the local
// dev database (docker-compose.dev.yml).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL || DEV_DATABASE_URL,
  },
});
