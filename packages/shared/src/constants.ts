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
 * Whether a shop type's prices include VAT. B2C and education shops show
 * prices with VAT; B2B shops show them without, and VAT is added at
 * checkout.
 */
export const PRICES_INCLUDE_VAT: Record<ShopType, boolean> = {
  b2c: true,
  b2b: false,
  edu: true,
};

/** Stripe: card payments through the shop's own Stripe account. */
export const PAYMENT_METHODS = ['stripe', 'invoice'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
