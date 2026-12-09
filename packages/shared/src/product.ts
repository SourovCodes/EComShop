import { z } from 'zod';
import { rappenSchema } from './money.js';

/** One price per shop type; a shop sells at the price for its type. */
export const productPricesSchema = z.object({
  /** Including VAT. */
  b2c: rappenSchema,
  /** Excluding VAT. */
  b2b: rappenSchema,
  /** Excluding VAT. */
  edu: rappenSchema,
});
export type ProductPrices = z.infer<typeof productPricesSchema>;

/** What an admin fills in to create or edit a product. */
export const productInputSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Required')
    .max(64)
    .regex(
      /^[A-Z0-9]+(-[A-Z0-9]+)*$/,
      'Use letters and digits, with single dashes between, e.g. NB-A5-DOT',
    ),
  name: z.string().trim().min(1, 'Required').max(200),
  description: z.string().trim().max(5000).default(''),
  prices: productPricesSchema,
  /** Shared by all shops. */
  stock: z
    .number({ error: 'Enter a whole number' })
    .int('Must be a whole number')
    .nonnegative('Can’t be negative'),
  /** Shops the product is active in; empty means it is sold nowhere. */
  shopIds: z
    .array(
      // Lower case, as PostgreSQL returns uuids, so duplicates are caught here.
      z.string().trim().toLowerCase().pipe(z.uuid('Pick a shop from the list')),
    )
    .refine((ids) => new Set(ids).size === ids.length, 'Each shop only once'),
});
export type ProductInput = z.input<typeof productInputSchema>;
/** A product input after validation (SKU upper case, defaults filled in). */
export type ProductInputData = z.output<typeof productInputSchema>;

/**
 * A product as stored and returned by the API. Stock may drop below zero
 * when two shops sell the last item at the same time.
 */
export const productSchema = productInputSchema.extend({
  id: z.string().min(1),
  stock: z.number().int(),
  /** When an admin archived it (ISO 8601), or null while it is active. */
  archivedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type Product = z.infer<typeof productSchema>;
