import {
  Logger,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  PRODUCT_IMAGE_DECODE_MAX_PIXELS,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_PIXELS,
  PRODUCT_IMAGE_SVG_MAX_BYTES,
  PRODUCT_IMAGE_SVG_SIZE,
  PRODUCT_IMAGE_SVG_TIMEOUT_SECONDS,
  PRODUCT_THUMBNAIL_SIZE,
  type ProductImageType,
} from '@ecomshop/shared';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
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
  /**
   * The upload without its metadata (location included), with the same
   * pixels; scaled down to PRODUCT_IMAGE_MAX_PIXELS when it had more, and
   * an SVG rendered as a PNG.
   */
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
 * decode as a JPEG, PNG, WebP or SVG image is refused (415). With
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
    new UnsupportedMediaTypeException('Upload a JPEG, PNG, WebP or SVG image');
  let metadata: Metadata;
  try {
    // Only the header: the pixel limits are checked below, ours.
    metadata = await sharp(file, { limitInputPixels: false }).metadata();
  } catch {
    throw refuse();
  }
  if (metadata.format === 'svg') return fromSvg(file, metadata, refuse);
  const format = FORMATS[metadata.format as keyof typeof FORMATS];
  if (!format) throw refuse();
  const pixels = metadata.width * metadata.height;
  if (pixels > PRODUCT_IMAGE_DECODE_MAX_PIXELS) {
    throw new PayloadTooLargeException(
      `Images can have up to ${PRODUCT_IMAGE_DECODE_MAX_PIXELS / 1_000_000} million pixels`,
    );
  }
  if (pixels > PRODUCT_IMAGE_MAX_PIXELS) {
    return shrink(file, metadata, refuse);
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
  const { width, height } = metadata.autoOrient;
  return {
    ...format,
    original,
    width,
    height,
    thumbnail: await thumbnail(file, refuse),
  };
}

/** The WebP thumbnail, turned as the photo says. */
async function thumbnail(file: Buffer, refuse: () => Error): Promise<Buffer> {
  try {
    return await sharp(file, { limitInputPixels: PRODUCT_IMAGE_MAX_PIXELS })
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
}

/**
 * Scales an image with more than PRODUCT_IMAGE_MAX_PIXELS down to just
 * fit, same shape, turned as the photo says, saved again in its own format
 * at high quality: a palette PNG stays a palette PNG, a JPEG or WebP over
 * PRODUCT_IMAGE_MAX_BYTES is saved again at a lower quality, and one still
 * over is refused (413). Its colour profile stays (CMYK is turned into
 * sRGB, which browsers show right); other metadata goes, as with every
 * upload. libvips shrinks while it reads (a JPEG even while it decodes),
 * and turns the photo after shrinking: measured on 400 MP JPEGs, 24 to 56
 * MB at its peak whatever the orientation, about 3 s.
 */
async function shrink(
  file: Buffer,
  metadata: Metadata,
  refuse: () => Error,
): Promise<PreparedImage> {
  const format = metadata.format as keyof typeof FORMATS;
  const { width, height } = metadata.autoOrient;
  const scale = Math.sqrt(PRODUCT_IMAGE_MAX_PIXELS / (width * height));
  const resize = () => {
    const resized = sharp(file, {
      limitInputPixels: PRODUCT_IMAGE_DECODE_MAX_PIXELS,
      sequentialRead: true,
    })
      .rotate()
      .resize(Math.floor(width * scale), Math.floor(height * scale), {
        fit: 'inside',
      });
    return metadata.space === 'cmyk'
      ? resized.toColourspace('srgb')
      : resized.keepIccProfile();
  };
  const save = (quality: number) => {
    if (format === 'png') {
      return resize().png({ palette: metadata.isPalette === true });
    }
    return format === 'jpeg'
      ? resize().jpeg({ quality })
      : resize().webp({ quality });
  };
  let output: { data: Buffer; info: OutputInfo } | undefined;
  try {
    for (const quality of format === 'png' ? [100] : [90, 75]) {
      output = await save(quality).toBuffer({ resolveWithObject: true });
      if (output.data.length <= PRODUCT_IMAGE_MAX_BYTES) break;
    }
  } catch {
    throw refuse();
  }
  if (!output || output.data.length > PRODUCT_IMAGE_MAX_BYTES) {
    throw new PayloadTooLargeException(
      `Scaled down to ${PRODUCT_IMAGE_MAX_PIXELS / 1_000_000} million pixels, it's still over ${PRODUCT_IMAGE_MAX_BYTES / 1024 / 1024} MB`,
    );
  }
  return {
    ...FORMATS[format],
    original: output.data,
    width: output.info.width,
    height: output.info.height,
    thumbnail: await thumbnail(output.data, refuse),
  };
}

/**
 * Renders an SVG as a PNG, PRODUCT_IMAGE_SVG_SIZE pixels on its longer
 * side (transparency kept). librsvg reads nothing outside the file: an
 * SVG from a buffer has no folder to load linked files from, and it never
 * fetches web addresses (tested). A drawing costs what it draws, not what
 * it shows, so SVGs over PRODUCT_IMAGE_SVG_MAX_BYTES are refused (413) and
 * one taking over PRODUCT_IMAGE_SVG_TIMEOUT_SECONDS to draw too (415).
 */
async function fromSvg(
  file: Buffer,
  metadata: Metadata,
  refuse: () => Error,
): Promise<PreparedImage> {
  if (file.length > PRODUCT_IMAGE_SVG_MAX_BYTES) {
    throw new PayloadTooLargeException(
      `SVG images can be up to ${PRODUCT_IMAGE_SVG_MAX_BYTES / 1024 / 1024} MB`,
    );
  }
  // sharp sizes an SVG at 72 dpi: render at the density that makes the
  // longer side the size wanted, so it's drawn sharp, not scaled up.
  const longer = Math.max(metadata.width || 1, metadata.height || 1);
  const density = Math.min(
    100_000,
    Math.max(1, (72 * PRODUCT_IMAGE_SVG_SIZE) / longer),
  );
  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(file, {
      density,
      limitInputPixels: PRODUCT_IMAGE_MAX_PIXELS,
    })
      .resize(PRODUCT_IMAGE_SVG_SIZE, PRODUCT_IMAGE_SVG_SIZE, { fit: 'inside' })
      .png()
      .timeout({ seconds: PRODUCT_IMAGE_SVG_TIMEOUT_SECONDS })
      .toBuffer({ resolveWithObject: true });
  } catch (error) {
    if (error instanceof Error && /timeout/i.test(error.message)) {
      throw new UnsupportedMediaTypeException(
        `This SVG takes over ${PRODUCT_IMAGE_SVG_TIMEOUT_SECONDS} s to draw`,
      );
    }
    throw refuse();
  }
  return {
    ...FORMATS.png,
    original: output.data,
    width: output.info.width,
    height: output.info.height,
    thumbnail: await thumbnail(output.data, refuse),
  };
}
