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
  /** Plain text, for product lists and previews. */
  shortDescription: z.string().trim().max(300).default(''),
  /**
   * Rich text as HTML, from the admin's editor. The API cleans it on save
   * (only the tags in LONG_DESCRIPTION_TAGS stay), so show it as returned.
   */
  longDescription: z
    .string()
    .trim()
    .max(50_000, 'The text is too long')
    .default(''),
  prices: productPricesSchema,
  /** Shared by all shops. */
  stock: z
    .number({ error: 'Enter a whole number' })
    .int('Must be a whole number')
    .nonnegative('Can’t be negative'),
  /** Sold in every shop when true; new products start inactive. */
  active: z.boolean().default(false),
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
});
export type Product = z.infer<typeof productSchema>;

/** The HTML tags the long description may use (the editor's formatting). */
export const LONG_DESCRIPTION_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
] as const;
