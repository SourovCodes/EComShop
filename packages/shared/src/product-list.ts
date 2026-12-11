import { z } from 'zod';
import type { ShopType } from './constants.js';
import { productSchema } from './product.js';

// The admin's products list: one page of products, searched, filtered and
// sorted by the API (GET /products), and the counts the dashboard shows
// (GET /products/stats).

/** At or below this stock, a product counts as low on stock (but not out). */
export const LOW_STOCK = 20;
/** Products per page, unless the request asks for another number. */
export const PRODUCT_PAGE_SIZE = 50;
export const PRODUCT_PAGE_MAX = 100;

export const PRODUCT_STATUSES = ['all', 'active', 'inactive'] as const;
/** Products needing attention: a price not set, low stock, out of stock. */
export const PRODUCT_ISSUES = [
  'none',
  'no-price',
  'low-stock',
  'out-of-stock',
] as const;
/** `name` is the title the list shows (B2C, else B2B, else Edu). */
export const PRODUCT_SORTS = [
  'name',
  'sku',
  'b2c',
  'b2b',
  'edu',
  'stock',
] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export type ProductIssue = (typeof PRODUCT_ISSUES)[number];
export type ProductSort = (typeof PRODUCT_SORTS)[number];

/**
 * The list's query string. Every field is optional; a missing one means
 * "all", "name", ascending, from the start. Unset prices sort last in
 * both directions.
 */
export const productListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(PRODUCT_STATUSES).default('all'),
  issue: z.enum(PRODUCT_ISSUES).default('none'),
  /** A manufacturer's id, or "none" for products without one. */
  manufacturer: z
    .union([z.literal('none'), z.uuid().transform((id) => id.toLowerCase())])
    .optional(),
  sort: z.enum(PRODUCT_SORTS).default('name'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PRODUCT_PAGE_MAX)
    .default(PRODUCT_PAGE_SIZE),
});
export type ProductListQuery = z.input<typeof productListQuerySchema>;
export type ProductListQueryData = z.output<typeof productListQuerySchema>;

/**
 * A product in the list: everything but the (long) descriptions, plus the
 * main image's thumbnail (null without images).
 */
export const productListItemSchema = productSchema
  .omit({
    shortDescription: true,
    longDescription: true,
    categoryIds: true,
    ean: true,
    mpn: true,
    minQuantity: true,
    quantityStep: true,
    kontorUpdatedAt: true,
  })
  .extend({
    thumbnailUrl: z.url().nullable(),
    /** Its manufacturer's name (null without one). */
    manufacturerName: z.string().nullable(),
  });
export type ProductListItem = z.infer<typeof productListItemSchema>;

export type ProductPage = {
  items: ProductListItem[];
  /** Products matching the search and filters, on every page. */
  total: number;
  /** Where the next page starts; null after the last one. */
  nextOffset: number | null;
};

/** Counts over every product, for the dashboard. */
export type ProductStats = {
  total: number;
  active: number;
  /** At least one shop type's price is not set. */
  noPrice: number;
  /** 1 to LOW_STOCK left. */
  lowStock: number;
  /** None left, or oversold. */
  outOfStock: number;
  /** Active, in stock and priced for every shop type. */
  ready: number;
  /** Active, but none left (or oversold). */
  activeOutOfStock: number;
  /** Active, in stock and priced for that type: what its shops can sell. */
  forSale: Record<ShopType, number>;
};
