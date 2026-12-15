// Plain constants and types with no Zod import, so apps that only need
// these (e.g. for display) can import '@ecomshop/shared/constants' without
// bundling Zod.

/** Every price in the system is in Swiss francs. */
export const CURRENCY = 'CHF';

/** Largest amount accepted anywhere: CHF 1,000,000.00. */
export const MAX_RAPPEN = 100_000_000;

export const SHOP_TYPES = ['b2c', 'b2b', 'edu'] as const;
export type ShopType = (typeof SHOP_TYPES)[number];

/**
 * Whether a shop type's prices include VAT. B2C shops show prices with VAT;
 * B2B and education shops show them without, and VAT is added at checkout.
 */
export const PRICES_INCLUDE_VAT: Record<ShopType, boolean> = {
  b2c: true,
  b2b: false,
  edu: false,
};

/**
 * The languages the catalog's texts exist in. German is the language they
 * are written in (and what Kontor sends); the others are translations of
 * it, entered in the admin or through the API.
 */
export const CONTENT_LOCALES = ['de', 'fr', 'it', 'en'] as const;
export type ContentLocale = (typeof CONTENT_LOCALES)[number];
export const SOURCE_LOCALE = 'de';
export const TRANSLATION_LOCALES = ['fr', 'it', 'en'] as const;
export type TranslationLocale = (typeof TRANSLATION_LOCALES)[number];
