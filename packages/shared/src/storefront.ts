import { z } from 'zod';
import {
  CATALOG_LANGUAGE,
  STOREFRONT_LANGUAGES,
  type ShopType,
} from './constants.js';
import type { CategoryImage } from './category.js';

// What the public storefront reads (GET /storefront/…, no sign-in): one
// shop's view of the catalog. Only active products and categories, texts
// already resolved for the shop's type, never another type's price and
// never a stock count.

/**
 * Whether a shop type's prices are shown to everyone. B2B prices stay
 * hidden until customers can sign in.
 */
export const PRICES_PUBLIC: Record<ShopType, boolean> = {
  b2c: true,
  b2b: false,
  edu: true,
};

/** A shop as the storefront needs it. */
export type StorefrontShop = {
  id: string;
  name: string;
  /** Names the shop in code (SHOPS). */
  key: string;
  type: ShopType;
  /** The settings only this shop has, as its schema in SHOPS describes. */
  settings: Record<string, unknown>;
  /** False: its products come without prices (PRICES_PUBLIC). */
  pricesShown: boolean;
  /** Whether its prices include VAT (PRICES_INCLUDE_VAT). */
  pricesIncludeVat: boolean;
};

/**
 * A category the shop shows: active, like every category above it. The
 * list has each parent before what is under it, siblings in their order.
 */
export type StorefrontCategory = {
  id: string;
  /** Null at the top level. */
  parentId: string | null;
  name: string;
  /** Unique among its siblings, so a path of slugs names one category. */
  slug: string;
  image: CategoryImage | null;
};

/** ?lang= on the routes that answer texts (categories, one product). */
export const storefrontLanguageQuerySchema = z.object({
  lang: z.enum(STOREFRONT_LANGUAGES).default(CATALOG_LANGUAGE),
});
export type StorefrontLanguageQueryData = z.output<
  typeof storefrontLanguageQuerySchema
>;

/** Products per page, unless the request asks for another number. */
export const STOREFRONT_PAGE_SIZE = 24;
export const STOREFRONT_PAGE_MAX = 100;

/** By price: products without a price come last, both ways. */
export const STOREFRONT_SORTS = ['name', 'price-asc', 'price-desc'] as const;
export type StorefrontSort = (typeof STOREFRONT_SORTS)[number];

/**
 * The product list's query string, every field optional. In a shop that
 * shows no prices, sorting by price sorts by name.
 */
export const storefrontProductsQuerySchema = z.object({
  /** The language to answer in; texts not translated come as stored. */
  lang: z.enum(STOREFRONT_LANGUAGES).default(CATALOG_LANGUAGE),
  /** In the title (as shown, or as the catalog stores it), SKU, EAN or MPN. */
  q: z.string().trim().max(200).optional(),
  /** Only products in this category or one under it. */
  category: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .optional(),
  /** Only this manufacturer's products. */
  manufacturer: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .optional(),
  /** `true`: only products in stock. */
  inStock: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  sort: z.enum(STOREFRONT_SORTS).default('name'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(STOREFRONT_PAGE_MAX)
    .default(STOREFRONT_PAGE_SIZE),
});
export type StorefrontProductsQuery = z.input<
  typeof storefrontProductsQuerySchema
>;
export type StorefrontProductsQueryData = z.output<
  typeof storefrontProductsQuerySchema
>;

/** A product in a list. */
export type StorefrontProductListItem = {
  id: string;
  /** Names the product in its address (looked up ignoring case). */
  sku: string;
  /** The title this shop shows. */
  name: string;
  /**
   * In rappen, for this shop's type. Null: not shown in this shop
   * (`pricesShown`), or no price set, so it can't be bought.
   */
  price: number | null;
  inStock: boolean;
  /** The main image's thumbnail; null without images. */
  thumbnailUrl: string | null;
  /** For a link to its brand page; null without a manufacturer. */
  manufacturerId: string | null;
  manufacturerName: string | null;
};

export type StorefrontProductPage = {
  items: StorefrontProductListItem[];
  /** Products matching the search and category, on every page. */
  total: number;
  /** Where the next page starts; null after the last one. */
  nextOffset: number | null;
};

export type StorefrontProductImage = {
  /** The original file; resize it as needed. */
  url: string;
  thumbnailUrl: string;
  /** Empty: use the product's title. */
  alt: string;
  /** In pixels, as shown. */
  width: number;
  height: number;
};

/** A manufacturer's logo: its picture's thumbnail (WebP, 320px at most). */
export type StorefrontManufacturerLogo = {
  url: string;
  /** In pixels, the picture as uploaded: for its shape only. */
  width: number;
  height: number;
};

/** A manufacturer with products the shop sells, for its brand pages. */
export type StorefrontManufacturer = {
  id: string;
  name: string;
  logo: StorefrontManufacturerLogo | null;
  /** Its active products. */
  productCount: number;
};

/** One product's page. */
export type StorefrontProduct = StorefrontProductListItem & {
  /** Its manufacturer's logo; null without a manufacturer or a picture. */
  manufacturerLogo: StorefrontManufacturerLogo | null;
  /** HTML, cleaned by the API when saved: show as returned. */
  shortDescription: string;
  longDescription: string;
  /** The main one first. */
  images: StorefrontProductImage[];
  /** '' for none. */
  ean: string;
  mpn: string;
  /** The fewest that can be ordered, and the step above it (null: any). */
  minQuantity: number | null;
  quantityStep: number | null;
  /** The categories of this shop it is in, of those the shop shows. */
  categoryIds: string[];
};
