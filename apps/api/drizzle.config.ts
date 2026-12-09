import { defineConfig } from 'drizzle-kit';

// drizzle-kit reads DATABASE_URL from apps/api/.env (see .env.example).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
});
