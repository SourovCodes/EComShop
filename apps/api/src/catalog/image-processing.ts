import {
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  PRODUCT_IMAGE_MAX_PIXELS,
  PRODUCT_THUMBNAIL_SIZE,
  type ProductImageType,
} from '@ecomshop/shared';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import sharp, { type Metadata } from 'sharp';
import { limiter } from './limiter.js';
import { stripMetadata } from './strip-metadata.js';

/**
 * CPUs a container's limit allows (cgroup v2 `cpu.max`, e.g. "100000
 * 100000" for one), rounded, at least 1; null without a limit.
 */
export function cpusFromCgroup(cpuMax: string): number | null {
  const [quota, period] = cpuMax.trim().split(/\s+/);
  const cpus = Number(quota) / Number(period);
  if (quota === 'max' || !Number.isFinite(cpus) || cpus <= 0) return null;
  return Math.max(1, Math.round(cpus));
}

/** CPUs this process may use: its container's limit, else the machine's. */
function availableCpus(): number {
  try {
    const cpus = cpusFromCgroup(readFileSync('/sys/fs/cgroup/cpu.max', 'utf8'));
    if (cpus) return cpus;
  } catch {
    // Not in a container with a limit (e.g. on a Mac).
  }
  return availableParallelism();
}

// One thread per image, and a few images at once: by default libvips
// starts a thread per core of the machine (12 on the server), which a
// container limited to one core only makes slower (measured: 82 ms of CPU
// an image, against 40 ms like this, 2 at once on one core). Node's thread
// pool (4) runs sharp's work, so more than 4 at once only wait.
sharp.concurrency(1);
const processing = limiter(Math.min(4, 2 * availableCpus()));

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
 * decode as a JPEG, PNG or WebP image is refused (415). Waits its turn
 * when as many as the CPUs allow are being processed.
 */
export function prepareImage(file: Buffer): Promise<PreparedImage> {
  return processing(() => prepare(file));
}

async function prepare(file: Buffer): Promise<PreparedImage> {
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
      .webp({ quality: 80, effort: 2 })
      .toBuffer();
  } catch {
    // The header was fine but the picture itself is broken.
    throw refuse();
  }
  const { width, height } = metadata.autoOrient;
  return { ...format, original, width, height, thumbnail };
}
