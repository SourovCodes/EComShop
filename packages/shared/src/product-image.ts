import { z } from 'zod';

// A product's images: up to PRODUCT_IMAGE_MAX, in order (the first is the
// main one). The API keeps each original as uploaded plus a small WebP
// thumbnail for the admin; the storefront resizes the original as needed.

export const PRODUCT_IMAGE_MAX = 10;
/** The largest upload, in bytes (20 MB). */
export const PRODUCT_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
/**
 * The most pixels an upload may have (width × height): room for 12,000 ×
 * 8,000 photos, while keeping a tiny file from decoding to gigabytes. Only
 * the thumbnail decodes it, shrinking as it reads: measured, a 100 MP PNG
 * takes about 50 MB at its peak, a JPEG under 10.
 */
export const PRODUCT_IMAGE_MAX_PIXELS = 100_000_000;
/**
 * The most pixels a file may have at all: up to this, one over
 * PRODUCT_IMAGE_MAX_PIXELS is scaled down to fit; past it, it's refused,
 * so a tiny file can't make the server decode billions of pixels.
 */
export const PRODUCT_IMAGE_DECODE_MAX_PIXELS = 500_000_000;
/** An SVG is turned into a PNG this many pixels on its longer side. */
export const PRODUCT_IMAGE_SVG_SIZE = 2000;
/**
 * The largest SVG, in bytes (2 MB): it's a drawing, and drawing a big one
 * takes the server's memory and time however small the picture.
 */
export const PRODUCT_IMAGE_SVG_MAX_BYTES = 2 * 1024 * 1024;
/** How long drawing an SVG may take, in seconds, before it's refused. */
export const PRODUCT_IMAGE_SVG_TIMEOUT_SECONDS = 10;
/** What is stored (an upload's own type; an SVG becomes a PNG). */
export const PRODUCT_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
/**
 * What may be uploaded: the stored types, and SVG (turned into a PNG,
 * PRODUCT_IMAGE_SVG_SIZE on its longer side).
 */
export const PRODUCT_IMAGE_UPLOAD_TYPES = [
  ...PRODUCT_IMAGE_TYPES,
  'image/svg+xml',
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
