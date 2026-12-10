import { z } from 'zod';
import { SHOP_TYPES } from './constants.js';
import type { Shop } from './shop.js';

// The admin's shops list: one page of shops, searched and filtered by the
// API (GET /shops), sorted by name.

/** Shops per page, unless the request asks for another number. */
export const SHOP_PAGE_SIZE = 50;
export const SHOP_PAGE_MAX = 100;

/** `all`, or one shop type. */
export const SHOP_TYPE_FILTERS = ['all', ...SHOP_TYPES] as const;
export type ShopTypeFilter = (typeof SHOP_TYPE_FILTERS)[number];

/**
 * The list's query string. Every field is optional; a missing one means
 * every type, from the start.
 */
export const shopListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  type: z.enum(SHOP_TYPE_FILTERS).default('all'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SHOP_PAGE_MAX)
    .default(SHOP_PAGE_SIZE),
});
export type ShopListQuery = z.input<typeof shopListQuerySchema>;
export type ShopListQueryData = z.output<typeof shopListQuerySchema>;

export type ShopPage = {
  items: Shop[];
  /** Shops matching the search and filter, on every page. */
  total: number;
  /** Where the next page starts; null after the last one. */
  nextOffset: number | null;
};
