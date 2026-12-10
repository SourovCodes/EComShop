import { z } from 'zod';

// A product's images: up to PRODUCT_IMAGE_MAX, in order (the first is the
// main one). The API keeps each original as uploaded plus a small WebP
// thumbnail for the admin; the storefront resizes the original as needed.

export const PRODUCT_IMAGE_MAX = 10;
/** The largest upload, in bytes (10 MB). */
export const PRODUCT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/**
 * The most pixels an upload may have (width × height): room for 8000 × 6000
 * photos, while keeping a tiny file from decoding to gigabytes.
 */
export const PRODUCT_IMAGE_MAX_PIXELS = 50_000_000;
/** What may be uploaded; anything else is refused. */
export const PRODUCT_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
/** The thumbnail's longest side, in pixels. */
export const PRODUCT_THUMBNAIL_SIZE = 320;
export const PRODUCT_IMAGE_ALT_MAX = 300;

export type ProductImageType = (typeof PRODUCT_IMAGE_TYPES)[number];

/** An image as the API returns it. */
export const productImageSchema = z.object({
  id: z.uuid(),
  /** The original file, as uploaded. */
  url: z.url(),
  /** A WebP copy, at most PRODUCT_THUMBNAIL_SIZE pixels on its longest side. */
  thumbnailUrl: z.url(),
  /** Empty: the storefront uses the product's title. */
  alt: z.string(),
  contentType: z.enum(PRODUCT_IMAGE_TYPES),
  /** In pixels, as shown (after the photo's own rotation). */
  width: z.int(),
  height: z.int(),
  /** In bytes. */
  size: z.int(),
});
export type ProductImage = z.infer<typeof productImageSchema>;

/** PATCH /products/:id/images/:imageId */
export const productImageAltSchema = z.object({
  alt: z.string().trim().max(PRODUCT_IMAGE_ALT_MAX),
});
export type ProductImageAltInput = z.infer<typeof productImageAltSchema>;

/** PUT /products/:id/images: every image of the product, in the new order. */
export const productImageOrderSchema = z.object({
  ids: z.array(z.uuid()).max(PRODUCT_IMAGE_MAX),
});
export type ProductImageOrderInput = z.infer<typeof productImageOrderSchema>;
