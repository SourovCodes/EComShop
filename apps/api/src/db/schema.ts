// Database tables, defined with Drizzle.
// After changing this file: `pnpm db:generate` writes a migration to
// ./drizzle (commit it), and `pnpm db:migrate` applies it locally.
import { PAYMENT_METHODS, SHOP_TYPES } from '@ecomshop/shared/constants';
import type { PaymentMethod } from '@ecomshop/shared/constants';
import { isNull, sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Set when an admin archives the row; null while it is active. */
const archivedAt = () => timestamp('archived_at', { withTimezone: true });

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

export const shopType = pgEnum('shop_type', SHOP_TYPES);
export const paymentMethod = pgEnum('payment_method', PAYMENT_METHODS);

/** The storefronts: each has its own domain and sells at its type's price. */
export const shops = pgTable(
  'shops',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    type: shopType().notNull(),
    /** As normalizeDomain stores it: lower case, punycode. */
    domain: text().notNull(),
    paymentMethods: paymentMethod('payment_methods')
      .array()
      .notNull()
      .$type<PaymentMethod[]>(),
    headerVariant: text('header_variant').notNull().default('default'),
    footerVariant: text('footer_variant').notNull().default('default'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: archivedAt(),
  },
  (table) => [
    // An archived shop gives its domain up for a new one.
    uniqueIndex('shops_domain_key')
      .on(table.domain)
      .where(isNull(table.archivedAt)),
  ],
);

/** Products are shared by all shops; product_shops says where each is sold. */
export const products = pgTable(
  'products',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Upper case, as productInputSchema stores it. */
    sku: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(''),
    /** In rappen. B2C includes VAT; B2B and education exclude it. */
    priceB2c: integer('price_b2c').notNull(),
    priceB2b: integer('price_b2b').notNull(),
    priceEdu: integer('price_edu').notNull(),
    /** Shared by all shops; may go below zero when two orders race. */
    stock: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: archivedAt(),
  },
  (table) => [
    uniqueIndex('products_sku_key')
      .on(table.sku)
      .where(isNull(table.archivedAt)),
    check(
      'products_prices_not_negative',
      sql`${table.priceB2c} >= 0 and ${table.priceB2b} >= 0 and ${table.priceEdu} >= 0`,
    ),
  ],
);

/**
 * Which shops a product is active in. Archiving keeps the links. A shop
 * with products can't be deleted (shops are archived, not deleted).
 */
export const productShops = pgTable(
  'product_shops',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.shopId] }),
    index('product_shops_shop_id_idx').on(table.shopId),
  ],
);

export type ShopRow = typeof shops.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
