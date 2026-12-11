import {
  Logger,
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
 * CPUs a container's limit allows, from its quota and period (cgroup v2
 * `cpu.max` is "<quota> <period>", e.g. "100000 100000" for one; cgroup
 * v1 has them in two files, -1 for none): rounded, at least 1; null
 * without a limit.
 */
export function cpusFromQuota(quota: string, period: string): number | null {
  const cpus = Number(quota.trim()) / Number(period.trim());
  if (!Number.isFinite(cpus) || cpus <= 0) return null;
  return Math.max(1, Math.round(cpus));
}

function read(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** CPUs this process may use: its container's limit, else the machine's. */
function availableCpus(): number {
  const v2 = read('/sys/fs/cgroup/cpu.max');
  if (v2) {
    const [quota = '', period = ''] = v2.trim().split(/\s+/);
    return cpusFromQuota(quota, period) ?? availableParallelism();
  }
  const quota = read('/sys/fs/cgroup/cpu/cpu.cfs_quota_us');
  const period = read('/sys/fs/cgroup/cpu/cpu.cfs_period_us');
  if (quota && period) {
    return cpusFromQuota(quota, period) ?? availableParallelism();
  }
  // Not in a container with a limit (e.g. on a Mac).
  return availableParallelism();
}

/**
 * How images are processed, for the CPUs this process may use. By default
 * libvips starts a thread per core of the machine (12 on the server), which
 * a container limited to one core only makes slower: measured there on 60
 * Kontor images, 78 ms of CPU an image that way, 44 ms with one thread and
 * 2 at once (12.7 against 22.7 images a second). Images queued with
 * `background` (the Kontor sync) take turns: 2 per CPU, at most 3, so one
 * of Node's 4 pool threads stays free for sign-ins (scrypt) and DNS
 * lookups. Each image gets the CPUs left over per place (at least 1
 * thread), so a lone upload on a bigger machine still uses several.
 */
export function processingPlan(cpus: number): {
  slots: number;
  threads: number;
} {
  const slots = Math.min(3, 2 * cpus);
  return { slots, threads: Math.max(1, Math.floor(cpus / slots)) };
}

export const PROCESSING = processingPlan(availableCpus());
sharp.concurrency(PROCESSING.threads);
const background = limiter(PROCESSING.slots);
new Logger('ImageProcessing').log(
  `${PROCESSING.slots} background images at once, ${PROCESSING.threads} thread(s) each`,
);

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
 * decode as a JPEG, PNG or WebP image is refused (415). With
 * `background`, it waits its turn behind other background images (see
 * PROCESSING); without (an admin's upload), it starts at once.
 */
export function prepareImage(
  file: Buffer,
  options: { background?: boolean } = {},
): Promise<PreparedImage> {
  return options.background ? background(() => prepare(file)) : prepare(file);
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
