// Database tables, defined with Drizzle.
// After changing this file: `pnpm db:generate` writes a migration to
// ./drizzle (commit it), and `pnpm db:migrate` applies it locally.
import { PAYMENT_METHODS, SHOP_TYPES } from '@ecomshop/shared/constants';
import type { AdminRole } from '@ecomshop/shared';
import type {
  PaymentMethod,
  TranslationLanguage,
} from '@ecomshop/shared/constants';
import type { KontorImageSkip } from '@ecomshop/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** People who can sign in to the admin panel. */
export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Stored lower case (signInSchema normalises it). */
    email: text().notNull(),
    /** Optional, empty for none (ADMIN_NAME_MAX). */
    name: text().notNull().default(''),
    /** scrypt, as `PasswordHasher` encodes it: `$scrypt$ln=…$salt$hash`. */
    passwordHash: text('password_hash').notNull(),
    /** admin: everything; shop_manager: only their shops (admin_user_shops). */
    role: text().$type<AdminRole>().notNull().default('admin'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('admin_users_email_key').on(table.email),
    check(
      'admin_users_role_check',
      sql`${table.role} in ('admin', 'shop_manager')`,
    ),
  ],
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

/**
 * The shops. Which ones exist is written in code (SHOPS in shared): the
 * API adds a row for a new one when it starts, with its name and type,
 * and keeps those as the code has them. The rest is edited in the admin.
 */
export const shops = pgTable(
  'shops',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Names the shop in code (SHOPS in shared); never changes. */
    key: text().notNull(),
    name: text().notNull(),
    type: shopType().notNull(),
    /**
     * As normalizeDomain stores it: lower case, punycode; null while the
     * shop has none (several may have none: NULLs don't clash).
     */
    domain: text(),
    /**
     * The domain as people write it (displayDomain: "bücher-shop.ch"), so
     * the list's search finds any part of it. Kept by ShopsService on every
     * save; null until then for rows written elsewhere (the seed, older
     * versions), which it fills in when the API starts.
     */
    domainDisplay: text('domain_display'),
    /** Its id in Kontor (the CRM), to sync categories from; null if none. */
    kontorShopId: text('kontor_shop_id'),
    paymentMethods: paymentMethod('payment_methods')
      .array()
      .notNull()
      .$type<PaymentMethod[]>(),
    /** The settings only this shop has, as its schema in SHOPS checks. */
    settings: jsonb().notNull().$type<Record<string, unknown>>().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('shops_domain_key').on(table.domain),
    uniqueIndex('shops_key_key').on(table.key),
  ],
);

/**
 * Manufacturers, imported from Kontor (the CRM) only: the Kontor sync
 * creates, renames and deletes them; nothing here edits them. `kontor_id`
 * is Kontor's id as sent ("075" and "75" are different manufacturers).
 */
export const manufacturers = pgTable(
  'manufacturers',
  {
    id: uuid().primaryKey().defaultRandom(),
    kontorId: text('kontor_id').notNull(),
    name: text().notNull(),
    /**
     * False when Kontor no longer has it but products here still use it,
     * so the sync kept it.
     */
    inKontor: boolean('in_kontor').notNull().default(true),
    /** Its picture (logo), if any: set together, like a category's. */
    imageKey: text('image_key'),
    imageThumbnailKey: text('image_thumbnail_key'),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('manufacturers_kontor_key').on(table.kontorId)],
);

/** Products are shared by all shops; an active one is sold in every shop. */
export const products = pgTable(
  'products',
  {
    id: uuid().primaryKey().defaultRandom(),
    /**
     * Letters, digits, - and _, as productInputSchema stores it; for a
     * Kontor product, Kontor's article number (Artnr) as sent. Unique
     * whatever the case.
     */
    sku: text().notNull(),
    // Texts in three versions, one per shop type. Any may be empty, meaning
    // "show the first filled one: B2C, B2B, Edu" (productText in shared);
    // at least one title is filled in.
    nameB2c: text('name_b2c').notNull().default(''),
    nameB2b: text('name_b2b').notNull().default(''),
    nameEdu: text('name_edu').notNull().default(''),
    shortDescriptionB2c: text('short_description_b2c').notNull().default(''),
    shortDescriptionB2b: text('short_description_b2b').notNull().default(''),
    shortDescriptionEdu: text('short_description_edu').notNull().default(''),
    /** Descriptions are HTML, cleaned by the API (see description.ts). */
    longDescriptionB2c: text('long_description_b2c').notNull().default(''),
    longDescriptionB2b: text('long_description_b2b').notNull().default(''),
    longDescriptionEdu: text('long_description_edu').notNull().default(''),
    active: boolean().notNull().default(false),
    /**
     * In rappen. B2C and education include VAT; B2B excludes it. null: no
     * price set, so shops of that type show the product but can't sell it.
     */
    priceB2c: integer('price_b2c'),
    priceB2b: integer('price_b2b'),
    priceEdu: integer('price_edu'),
    /** Shared by all shops; may go below zero when two orders race. */
    stock: integer().notNull().default(0),
    /** Its manufacturer (from Kontor), if any. */
    manufacturerId: uuid('manufacturer_id').references(() => manufacturers.id),
    /** EAN barcode ('' for none); not unique, as in Kontor. */
    ean: text().notNull().default(''),
    /** Manufacturer part number ('' for none). */
    mpn: text().notNull().default(''),
    /** The fewest that can be ordered, and the step above it (null: any). */
    minQuantity: integer('min_quantity'),
    quantityStep: integer('quantity_step'),
    /**
     * null for a product made here; for one from Kontor (read-only here),
     * whether Kontor still has it (a full sync sets false and makes it
     * inactive when Kontor dropped it).
     */
    inKontor: boolean('in_kontor'),
    /** Kontor's last change to it (Updatedatum), as Kontor sends it. */
    kontorUpdatedAt: text('kontor_updated_at'),
    /**
     * Its image files in Kontor, main one first (null for a product made
     * here). Every sync fetches the images of products whose stored ones
     * differ, so files that failed once are tried again next time.
     */
    kontorImages: text('kontor_images').array(),
    /**
     * Its Kontor files that can never be taken (an SVG, too large, gone
     * from Kontor's server, not a picture), each with why: left out until
     * Kontor's list changes, so they aren't fetched on every sync, and
     * listed in the admin until then (migration 0019).
     */
    kontorImageSkips: jsonb('kontor_image_skips').$type<KontorImageSkip[]>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('products_sku_lower_key').on(sql`lower(${table.sku})`),
    index('products_manufacturer_idx').on(table.manufacturerId),
    check(
      'products_prices_not_negative',
      sql`${table.priceB2c} >= 0 and ${table.priceB2b} >= 0 and ${table.priceEdu} >= 0`,
    ),
  ],
);

/**
 * A product's images, in `position` order (0 is the main one). The files
 * live in object storage (R2), under `key` (the original as uploaded) and
 * `thumbnail_key` (a small WebP copy for the admin).
 */
export const productImages = pgTable(
  'product_images',
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    position: integer().notNull(),
    key: text().notNull(),
    thumbnailKey: text('thumbnail_key').notNull(),
    /** image/jpeg, image/png or image/webp, read from the file itself. */
    contentType: text('content_type').notNull(),
    /** In pixels, as shown (after the photo's own rotation). */
    width: integer().notNull(),
    height: integer().notNull(),
    /** In bytes. */
    size: integer().notNull(),
    alt: text().notNull().default(''),
    /** Its file name in Kontor, for an image the Kontor sync added. */
    kontorFile: text('kontor_file'),
    createdAt: createdAt(),
  },
  (table) => [
    index('product_images_product_position_idx').on(
      table.productId,
      table.position,
    ),
  ],
);

/**
 * Each shop's category tree. `position` orders siblings (0…n-1 under one
 * parent); slugs are unique among siblings, the top level included (nulls
 * not distinct), so a path of slugs names one category.
 */
export const categories = pgTable(
  'categories',
  {
    id: uuid().primaryKey().defaultRandom(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id),
    position: integer().notNull(),
    name: text().notNull(),
    slug: text().notNull(),
    active: boolean().notNull().default(true),
    /** Its picture, if any: set together, like a product image's. */
    imageKey: text('image_key'),
    imageThumbnailKey: text('image_thumbnail_key'),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    /**
     * Its id in Kontor (the CRM) when it came from there, any text; null
     * for categories made here. Set only by the Kontor sync.
     */
    kontorCategoryId: text('kontor_category_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    // One category per Kontor category in a shop (NULLs don't clash).
    unique('categories_shop_kontor_key').on(
      table.shopId,
      table.kontorCategoryId,
    ),
    unique('categories_sibling_slug_key')
      .on(table.shopId, table.parentId, table.slug)
      .nullsNotDistinct(),
    index('categories_shop_parent_position_idx').on(
      table.shopId,
      table.parentId,
      table.position,
    ),
  ],
);

/** Which categories a product is in (several, in any shops' trees). */
export const productCategories = pgTable(
  'product_categories',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.categoryId] }),
    index('product_categories_category_idx').on(table.categoryId),
  ],
);

/**
 * A product's texts in another language than the catalog's (fr, it, en),
 * in the same versions as the product's own; '' for a version not
 * translated. Typed in the admin or sent by a translation tool.
 */
export const productTranslations = pgTable(
  'product_translations',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    language: text().$type<TranslationLanguage>().notNull(),
    nameB2c: text('name_b2c').notNull().default(''),
    nameB2b: text('name_b2b').notNull().default(''),
    nameEdu: text('name_edu').notNull().default(''),
    shortDescriptionB2c: text('short_description_b2c').notNull().default(''),
    shortDescriptionB2b: text('short_description_b2b').notNull().default(''),
    shortDescriptionEdu: text('short_description_edu').notNull().default(''),
    longDescriptionB2c: text('long_description_b2c').notNull().default(''),
    longDescriptionB2b: text('long_description_b2b').notNull().default(''),
    longDescriptionEdu: text('long_description_edu').notNull().default(''),
    /**
     * A hash of the product's own nine texts when this was saved
     * (productSourceHash): another one today means they changed since.
     */
    sourceHash: text('source_hash').notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.language] }),
    check(
      'product_translations_language_check',
      sql`${table.language} in ('fr', 'it', 'en')`,
    ),
  ],
);

/**
 * A category's name in another language. Gone with its category (deleting
 * a branch, a Kontor sync).
 */
export const categoryTranslations = pgTable(
  'category_translations',
  {
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    language: text().$type<TranslationLanguage>().notNull(),
    name: text().notNull(),
    /** The category's own name when this was saved. */
    sourceName: text('source_name').notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.categoryId, table.language] }),
    check(
      'category_translations_language_check',
      sql`${table.language} in ('fr', 'it', 'en')`,
    ),
  ],
);

/**
 * Kontor product syncs, run in the background one at a time (the partial
 * unique index), with their progress, counts and problems.
 */
export const kontorSyncRuns = pgTable(
  'kontor_sync_runs',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** full | changes */
    kind: text().notNull(),
    /** manual | auto */
    trigger: text().notNull(),
    /** running | done | failed | stopped | interrupted */
    status: text().notNull().default('running'),
    /** manufacturers | reading | products | images */
    phase: text().notNull().default('manufacturers'),
    done: integer().notNull().default(0),
    total: integer().notNull().default(0),
    /** What within the phase, e.g. which shop type is being read. */
    detail: text(),
    phaseStartedAt: timestamp('phase_started_at', { withTimezone: true }),
    /** When the current step (e.g. one request to Kontor) began. */
    stepStartedAt: timestamp('step_started_at', { withTimezone: true }),
    counts: jsonb().$type<Record<string, number>>().notNull().default({}),
    problems: jsonb().$type<string[]>().notNull().default([]),
    /** The latest Updatedatum read; the next changes run starts there. */
    cursor: text(),
    /** Why it failed. */
    error: text(),
    startedAt: timestamp('started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    /**
     * Stamped every few seconds by the API process doing the run: a running
     * run with an old stamp was left by a process that stopped.
     */
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('kontor_sync_runs_one_running')
      .on(table.status)
      .where(sql`${table.status} = 'running'`),
    index('kontor_sync_runs_started_idx').on(table.startedAt),
  ],
);

/** Kontor settings: one row (id 1). */
export const kontorSettings = pgTable('kontor_settings', {
  id: integer().primaryKey().default(1),
  /** Hours between automatic changes syncs; null: off. */
  autoSyncHours: integer('auto_sync_hours'),
  updatedAt: updatedAt(),
});

/**
 * Kontor's category tree for a shop as it was just before a send replaced
 * it, rows exactly as Kontor sent them, so it can be put back.
 */
export const kontorCategoryBackups = pgTable(
  'kontor_category_backups',
  {
    id: uuid().primaryKey().defaultRandom(),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id),
    kontorShopId: text('kontor_shop_id').notNull(),
    /** [{ Katid, Katidparent, Katname }], as Kontor sent them. */
    categories: jsonb()
      .$type<{ Katid: string; Katidparent: string; Katname: string }[]>()
      .notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('kontor_category_backups_shop_idx').on(table.shopId)],
);

/** The shops a shop manager manages (admins have every shop, no rows). */
export const adminUserShops = pgTable(
  'admin_user_shops',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    shopId: uuid('shop_id')
      .notNull()
      .references(() => shops.id),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.shopId] }),
    index('admin_user_shops_shop_idx').on(table.shopId),
  ],
);

export type ShopRow = typeof shops.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type ManufacturerRow = typeof manufacturers.$inferSelect;
export type ProductImageRow = typeof productImages.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type KontorSyncRunRow = typeof kontorSyncRuns.$inferSelect;
