import { z } from 'zod';
import type { ShopType } from './constants.js';
import type { CategoryImage } from './category.js';

// What a shop's storefront app reads (GET /storefront/…, no sign-in): one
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

/** A shop as its storefront needs it. */
export type StorefrontShop = {
  id: string;
  /** Its short name, which its storefront app asks for it by. */
  key: string | null;
  name: string;
  type: ShopType;
  /** False: its products come without prices (PRICES_PUBLIC). */
  pricesShown: boolean;
  /** Whether its prices include VAT (PRICES_INCLUDE_VAT). */
  pricesIncludeVat: boolean;
  /** Shipping per order in rappen (null: not charged); see shippingCost. */
  shippingFee: number | null;
  /** Orders from this much are sent free (null: never). */
  freeShippingFrom: number | null;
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

/** Products per page, unless the request asks for another number. */
export const STOREFRONT_PAGE_SIZE = 24;
export const STOREFRONT_PAGE_MAX = 100;

/**
 * `newest`: the product added last first. By price: products without a
 * price come last, both ways.
 */
export const STOREFRONT_SORTS = [
  'name',
  'newest',
  'price-asc',
  'price-desc',
] as const;
export type StorefrontSort = (typeof STOREFRONT_SORTS)[number];

/**
 * The product list's query string, every field optional. In a shop that
 * shows no prices, sorting by price sorts by name.
 */
export const storefrontProductsQuerySchema = z.object({
  /** In the title the shop shows, the SKU, EAN or MPN. */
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
  /** Null without a manufacturer. */
  manufacturerId: string | null;
  manufacturerName: string | null;
};

export type StorefrontProductPage = {
  items: StorefrontProductListItem[];
  /** Products matching the search and filters, on every page. */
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

/** One product's page. */
export type StorefrontProduct = StorefrontProductListItem & {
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

// The cart. A storefront keeps what the visitor picked (SKUs and
// quantities) in the browser and asks the API what that is right now:
// names, prices, what can't be bought any more, shipping and the total.
// Nothing is stored for it.

/** Different products in one cart, and the most of one product. */
export const CART_LINES_MAX = 100;
export const CART_QUANTITY_MAX = 10_000;

export const cartInputSchema = z.object({
  items: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(64),
        quantity: z.number().int().min(1).max(CART_QUANTITY_MAX),
      }),
    )
    .max(CART_LINES_MAX),
});
export type CartInput = z.input<typeof cartInputSchema>;
export type CartInputData = z.output<typeof cartInputSchema>;

/**
 * The quantity of a product nearest to the one asked for that can be
 * ordered: at least its minimum (1 without one), then up in its steps
 * (rounded up to the next one), never over CART_QUANTITY_MAX.
 */
export function fitQuantity(
  asked: number,
  minQuantity: number | null,
  quantityStep: number | null,
): number {
  const min = Math.max(1, minQuantity ?? 1);
  const step = Math.max(1, quantityStep ?? 1);
  const wanted = Math.max(min, Math.floor(asked) || min);
  let fitted = min + Math.ceil((wanted - min) / step) * step;
  while (fitted > CART_QUANTITY_MAX && fitted - step >= min) fitted -= step;
  return fitted;
}

/** Why a line can't be ordered as it is. */
export type CartProblem = 'noPrice' | 'outOfStock';

export type StorefrontCartLine = {
  product: StorefrontProductListItem;
  minQuantity: number | null;
  quantityStep: number | null;
  /** As asked, fitted to the product's minimum and step (fitQuantity). */
  quantity: number;
  /** Price times quantity in rappen; null without a price. */
  total: number | null;
  problem: CartProblem | null;
};

export type StorefrontCart = {
  /** In the order asked; a SKU asked twice is one line. */
  lines: StorefrontCartLine[];
  /** SKUs asked for that the shop doesn't sell (any more). */
  removed: string[];
  /** The lines that can be ordered, in rappen. */
  subtotal: number;
  /** For that subtotal (shippingCost); 0 when free or not charged. */
  shipping: number;
  total: number;
  /** Something to order, and no line with a problem. */
  orderable: boolean;
};
