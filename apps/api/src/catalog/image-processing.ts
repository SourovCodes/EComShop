import {
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  PRODUCT_IMAGE_MAX_PIXELS,
  PRODUCT_THUMBNAIL_SIZE,
  type ProductImageType,
} from '@ecomshop/shared';
import sharp, { type Metadata } from 'sharp';
import { stripMetadata } from './strip-metadata.js';

const FORMATS = {
  jpeg: { contentType: 'image/jpeg', extension: 'jpg' },
  png: { contentType: 'image/png', extension: 'png' },
  webp: { contentType: 'image/webp', extension: 'webp' },
} as const satisfies Record<
  string,
  { contentType: ProductImageType; extension: string }
>;

export type PreparedImage = {
  /** The upload without its metadata (location included); same pixels. */
  original: Buffer;
  contentType: ProductImageType;
  extension: string;
  /** As shown: after the photo's own rotation (EXIF orientation). */
  width: number;
  height: number;
  /** WebP, at most PRODUCT_THUMBNAIL_SIZE pixels on its longest side. */
  thumbnail: Buffer;
};

/**
 * Reads an upload and makes its thumbnail. The type comes from the file's
 * contents, not from its name or the browser's word, and a file that doesn't
 * decode as a JPEG, PNG or WebP image is refused (415).
 */
export async function prepareImage(file: Buffer): Promise<PreparedImage> {
  const refuse = () =>
    new UnsupportedMediaTypeException('Upload a JPEG, PNG or WebP image');
  let metadata: Metadata;
  try {
    metadata = await sharp(file).metadata();
  } catch {
    throw refuse();
  }
  const format = FORMATS[metadata.format as keyof typeof FORMATS];
  if (!format) throw refuse();
  if (metadata.width * metadata.height > PRODUCT_IMAGE_MAX_PIXELS) {
    throw new PayloadTooLargeException(
      `Images can have up to ${PRODUCT_IMAGE_MAX_PIXELS / 1_000_000} million pixels`,
    );
  }
  let original: Buffer;
  try {
    original = stripMetadata(
      file,
      metadata.format as keyof typeof FORMATS,
      metadata.orientation,
    );
  } catch {
    throw refuse();
  }
  let thumbnail: Buffer;
  try {
    thumbnail = await sharp(file, {
      limitInputPixels: PRODUCT_IMAGE_MAX_PIXELS,
    })
      .rotate()
      .resize(PRODUCT_THUMBNAIL_SIZE, PRODUCT_THUMBNAIL_SIZE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    // The header was fine but the picture itself is broken.
    throw refuse();
  }
  const { width, height } = metadata.autoOrient;
  return { ...format, original, width, height, thumbnail };
}
