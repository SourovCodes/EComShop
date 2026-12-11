import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Applies the migrations once, before any test file runs, when
    // DATABASE_URL points at a PostgreSQL for the database tests.
    globalSetup: ['./test/migrate-test-db.ts'],
    // The database tests count rows across the whole database (e.g. the
    // dashboard's stats), so files run one after another.
    fileParallelism: false,
  },
});
