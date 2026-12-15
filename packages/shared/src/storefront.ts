import { z } from 'zod';
import { CONTENT_LOCALES, SOURCE_LOCALE, type ShopType } from './constants.js';

// What the shops' storefronts read from the API's public, read-only
// endpoints (/storefront/shops/:shopId/...). Only active products, with the
// shop type's texts and price.

/**
 * `?lang=`: the language of the product texts, German when left out. A
 * text with no translation in that language comes in German.
 */
export const storefrontLangQuerySchema = z.object({
  lang: z.enum(CONTENT_LOCALES).default(SOURCE_LOCALE),
});
export type StorefrontLangQuery = z.input<typeof storefrontLangQuerySchema>;
export type StorefrontLangQueryData = z.output<
  typeof storefrontLangQuerySchema
>;

/** Products per page on a storefront, unless the request asks for another number. */
export const STOREFRONT_PAGE_SIZE = 24;
export const STOREFRONT_PAGE_MAX = 100;

/** `?lang=&offset=&limit=` for a storefront's products list. */
export const storefrontProductQuerySchema = storefrontLangQuerySchema.extend({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(STOREFRONT_PAGE_MAX)
    .default(STOREFRONT_PAGE_SIZE),
});
export type StorefrontProductQuery = z.input<
  typeof storefrontProductQuerySchema
>;
export type StorefrontProductQueryData = z.output<
  typeof storefrontProductQuerySchema
>;

/** The shop as a storefront sees it. */
export type StorefrontShop = {
  id: string;
  name: string;
  type: ShopType;
  /** Whether its prices include VAT (B2C) or not (B2B, Edu). */
  pricesIncludeVat: boolean;
};

/** A product in a storefront's list. */
export type StorefrontProductSummary = {
  id: string;
  sku: string;
  /**
   * The shop type's title (else the first filled version), in the language
   * asked for when it is translated, else in German.
   */
  name: string;
  /** In rappen, the shop type's price; null when none is set (can't be bought). */
  price: number | null;
  inStock: boolean;
  /** The main image's 320px thumbnail, or null without images. */
  thumbnailUrl: string | null;
};

export type StorefrontProductPage = {
  items: StorefrontProductSummary[];
  total: number;
  nextOffset: number | null;
};

export type StorefrontProductImage = {
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  alt: string;
};

/** One product's page on a storefront. */
export type StorefrontProduct = Omit<
  StorefrontProductSummary,
  'thumbnailUrl'
> & {
  /** HTML, cleaned by the API (DESCRIPTION_TAGS): safe to show as is. */
  shortDescription: string;
  longDescription: string;
  manufacturerName: string | null;
  /** Main image first. */
  images: StorefrontProductImage[];
};
