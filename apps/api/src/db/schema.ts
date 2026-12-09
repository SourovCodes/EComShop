// Database tables, defined with Drizzle.
// After changing this file: `pnpm db:generate` writes a migration to
// ./drizzle (commit it), and `pnpm db:migrate` applies it locally.
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** People who can sign in to the admin panel. */
export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Stored lower case (signInSchema normalises it). */
    email: text().notNull(),
    /** scrypt, as `PasswordHasher` encodes it: `$scrypt$ln=…$salt$hash`. */
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex('admin_users_email_key').on(table.email)],
);

/** Signed-in browsers (@nestjs/authentication's SessionStore). */
export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the cookie token; the token itself is never stored. */
    id: text().primaryKey(),
    /**
     * The admin's id. No foreign key: the store is generic (its contract
     * tests use ids of no real user). A session whose admin is gone finds
     * no user on its next request, which ends it.
     */
    userId: text('user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastActiveAt: timestamp('last_active_at', {
      withTimezone: true,
    }).notNull(),
    /** Second-factor state; unused until 2FA is turned on. */
    mfa: text(),
    metadata: jsonb().$type<Record<string, unknown>>(),
  },
  (table) => [
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
  ],
);

export type AdminUserRow = typeof adminUsers.$inferSelect;
