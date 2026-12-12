import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import {
  PRODUCT_IMAGE_MAX,
  type ProductImage,
  type ProductImageType,
} from '@ecomshop/shared';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { productImages, products, type ProductImageRow } from '../db/schema.js';
import { prepareImage, type PreparedImage } from './image-processing.js';
import { noReserve, unlimited, type Reserve, type Slot } from './limiter.js';
import { fromKontor } from './products.service.js';

/** Keys are unique per upload, so their files never change. */
const CACHE_FOREVER = 'public, max-age=31536000, immutable';
/** How long a Kontor image's two uploads may take together. */
const UPLOAD_TIMEOUT_MS = 60_000;

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * A product's images: the files in storage (the media folder), the order and alt texts in
 * the database. Every change applies at once (no draft state).
 */
@Injectable()
export class ProductImagesService {
  private readonly logger = new Logger(ProductImagesService.name);

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly disk: StorageDisk,
  ) {}

  /** The product's images, main one first. */
  async list(productId: string): Promise<ProductImage[]> {
    await this.assertProduct(this.db, productId);
    return this.rows(this.db, productId);
  }

  /** Adds an image at the end. Checks and stores the file first. */
  async add(productId: string, file: Buffer): Promise<ProductImage> {
    // Fail fast before the work; checked again under the lock below.
    await this.assertEditable(this.db, productId);
    await this.assertRoom(this.db, productId);

    const image = await prepareImage(file);
    const id = crypto.randomUUID();
    const key = `products/${productId}/${id}.${image.extension}`;
    const thumbnailKey = `products/${productId}/${id}-thumb.webp`;
    await this.disk.put(key, image.original, {
      contentType: image.contentType,
      cacheControl: CACHE_FOREVER,
    });
    try {
      await this.disk.put(thumbnailKey, image.thumbnail, {
        contentType: 'image/webp',
        cacheControl: CACHE_FOREVER,
      });
      const [row] = await this.db.transaction(async (tx) => {
        await this.lockProduct(tx, productId, true);
        const position = await this.assertRoom(tx, productId);
        return tx
          .insert(productImages)
          .values({
            id,
            productId,
            position,
            key,
            thumbnailKey,
            contentType: image.contentType,
            width: image.width,
            height: image.height,
            size: image.original.length,
          })
          .returning();
      });
      return this.toImage(row);
    } catch (error) {
      await this.deleteFiles([key, thumbnailKey]);
      throw error;
    }
  }

  async setAlt(
    productId: string,
    imageId: string,
    alt: string,
  ): Promise<ProductImage> {
    await this.assertEditable(this.db, productId);
    const [row] = await this.db
      .update(productImages)
      .set({ alt })
      .where(
        and(
          eq(productImages.id, imageId),
          eq(productImages.productId, productId),
        ),
      )
      .returning();
    if (!row) throw imageNotFound();
    return this.toImage(row);
  }

  /** `ids` must name every image of the product once, in the new order. */
  async reorder(productId: string, ids: string[]): Promise<ProductImage[]> {
    return this.db.transaction(async (tx) => {
      await this.lockProduct(tx, productId, true);
      const current = await tx
        .select({ id: productImages.id })
        .from(productImages)
        .where(eq(productImages.productId, productId));
      const known = new Set(current.map((row) => row.id));
      if (
        ids.length !== known.size ||
        new Set(ids).size !== ids.length ||
        !ids.every((id) => known.has(id))
      ) {
        throw new BadRequestException(
          'Send every image of this product once, in the new order',
        );
      }
      for (const [position, id] of ids.entries()) {
        await tx
          .update(productImages)
          .set({ position })
          .where(eq(productImages.id, id));
      }
      return this.rows(tx, productId);
    });
  }

  /** Removes an image and its files; the ones after it move up. */
  async remove(productId: string, imageId: string): Promise<void> {
    const removed = await this.db.transaction(async (tx) => {
      await this.lockProduct(tx, productId, true);
      const [row] = await tx
        .delete(productImages)
        .where(
          and(
            eq(productImages.id, imageId),
            eq(productImages.productId, productId),
          ),
        )
        .returning();
      if (!row) throw imageNotFound();
      await tx
        .update(productImages)
        .set({ position: sql`${productImages.position} - 1` })
        .where(
          and(
            eq(productImages.productId, productId),
            sql`${productImages.position} > ${row.position}`,
          ),
        );
      return row;
    });
    // After the commit: a failure here leaves unused files, not a broken image.
    await this.deleteFiles([removed.key, removed.thumbnailKey]);
  }

  private async rows(db: Db | Tx, productId: string): Promise<ProductImage[]> {
    const rows = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(asc(productImages.position), asc(productImages.id));
    return rows.map((row) => this.toImage(row));
  }

  /**
   * Stores an image and its thumbnail at the same time. If either fails,
   * the other is deleted (best effort) so nothing is left unused. Gives up
   * after `UPLOAD_TIMEOUT_MS`, so a stalled upload doesn't hold its place.
   */
  private async putBoth(
    key: string,
    thumbnailKey: string,
    image: PreparedImage,
  ): Promise<void> {
    const signal = AbortSignal.timeout(UPLOAD_TIMEOUT_MS);
    const results = await Promise.allSettled([
      this.disk.put(key, image.original, {
        contentType: image.contentType,
        cacheControl: CACHE_FOREVER,
        signal,
      }),
      this.disk.put(thumbnailKey, image.thumbnail, {
        contentType: 'image/webp',
        cacheControl: CACHE_FOREVER,
        signal,
      }),
    ]);
    const failure = results.find((each) => each.status === 'rejected');
    if (!failure) return;
    const stored = [key, thumbnailKey].filter(
      (_, i) => results[i].status === 'fulfilled',
    );
    if (stored.length > 0) await this.disk.delete(stored).catch(() => {});
    throw failure.reason;
  }

  /**
   * Makes a Kontor product's images Kontor's `files`, in that order (the
   * first is the main one): fetches and stores the ones not here yet
   * (`load` reads a file from Kontor), removes the others. A file that
   * can't be read or isn't a picture we take is left out, as a problem.
   * Only the Kontor product sync calls this.
   */
  async syncFromKontor(
    productId: string,
    files: string[],
    load: (file: string) => Promise<Buffer>,
    /**
     * How many at once, over every product the caller syncs: `image` runs
     * one file's whole download, processing and upload (and so bounds how
     * many are in memory), `download` its download, `upload` its two
     * uploads. Processing has its own limit (`prepareImage`'s background
     * queue). Each step frees its place as soon as it's done, so a slow
     * upload doesn't hold up downloads. `memory` reserves each file's
     * bytes (twice: the download and its stripped copy) from when it's
     * downloaded until it's stored; the download keeps its place until
     * there's room, so few downloaded files wait outside the budget.
     */
    limits: Partial<Record<'image' | 'download' | 'upload', Slot>> & {
      memory?: Reserve;
    } = {},
  ): Promise<{
    added: number;
    removed: number;
    problems: string[];
    /** The files that couldn't be taken, with why. */
    failed: Array<{ file: string; error: unknown }>;
  }> {
    const {
      image = unlimited,
      download = unlimited,
      upload = unlimited,
      memory = noReserve,
    } = limits;
    const wanted = [...new Set(files)].slice(0, PRODUCT_IMAGE_MAX);
    const current = await this.db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(asc(productImages.position));
    const have = new Set(current.map((row) => row.kontorFile));
    const problems: string[] = [];
    const failed: Array<{ file: string; error: unknown }> = [];
    const stored: Array<{
      file: string;
      id: string;
      key: string;
      thumbnailKey: string;
      // Only what the row needs: the files' bytes are let go once stored.
      contentType: string;
      width: number;
      height: number;
      size: number;
    }> = [];
    // Each as the caller's `limits` allow;
    // results are kept in Kontor's order.
    const results = await Promise.all(
      wanted
        .filter((name) => !have.has(name))
        .map((file) =>
          image(async () => {
            let release = () => {};
            try {
              const buffer = await download(async () => {
                const loaded = await load(file);
                release = await memory(loaded.length * 2);
                return loaded;
              });
              const image = await prepareImage(buffer, { background: true });
              const id = crypto.randomUUID();
              const key = `products/${productId}/${id}.${image.extension}`;
              const thumbnailKey = `products/${productId}/${id}-thumb.webp`;
              await upload(() => this.putBoth(key, thumbnailKey, image));
              return {
                ok: true as const,
                file,
                id,
                key,
                thumbnailKey,
                contentType: image.contentType,
                width: image.width,
                height: image.height,
                size: image.original.length,
              };
            } catch (error) {
              return { ok: false as const, file, error };
            } finally {
              release();
            }
          }),
        ),
    );
    for (const result of results) {
      if (result.ok) {
        const { ok: _, ...each } = result;
        stored.push(each);
      } else {
        failed.push({ file: result.file, error: result.error });
        problems.push(
          `${result.file}: ${result.error instanceof Error ? result.error.message : String(result.error)}`,
        );
      }
    }
    const removed = current.filter(
      (row) => row.kontorFile === null || !wanted.includes(row.kontorFile),
    );
    const order = wanted.filter(
      (file) => have.has(file) || stored.some((each) => each.file === file),
    );
    const unchangedOrder =
      stored.length === 0 &&
      removed.length === 0 &&
      current.every((row, index) => row.kontorFile === order[index]);
    if (unchangedOrder) return { added: 0, removed: 0, problems, failed };
    try {
      await this.db.transaction(async (tx) => {
        await this.lockProduct(tx, productId, false);
        if (removed.length > 0) {
          await tx.delete(productImages).where(
            inArray(
              productImages.id,
              removed.map((row) => row.id),
            ),
          );
        }
        if (stored.length > 0) {
          await tx.insert(productImages).values(
            stored.map(({ file, ...each }) => ({
              ...each,
              productId,
              position: order.indexOf(file),
              kontorFile: file,
            })),
          );
        }
        for (const row of current) {
          if (row.kontorFile === null || !order.includes(row.kontorFile)) {
            continue;
          }
          const position = order.indexOf(row.kontorFile);
          if (position !== row.position) {
            await tx
              .update(productImages)
              .set({ position })
              .where(eq(productImages.id, row.id));
          }
        }
      });
    } catch (error) {
      await this.deleteFiles(
        stored.flatMap((each) => [each.key, each.thumbnailKey]),
      );
      throw error;
    }
    if (removed.length > 0) {
      await this.deleteFiles(
        removed.flatMap((row) => [row.key, row.thumbnailKey]),
      );
    }
    return {
      added: stored.length,
      removed: removed.length,
      problems,
      failed,
    };
  }

  private async assertProduct(db: Db | Tx, productId: string) {
    const [row] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId));
    if (!row) throw new NotFoundException('Product not found');
  }

  /** 404 without the product, 409 for one from Kontor (Kontor's images). */
  private async assertEditable(db: Db | Tx, productId: string) {
    const [row] = await db
      .select({ inKontor: products.inKontor })
      .from(products)
      .where(eq(products.id, productId));
    if (!row) throw new NotFoundException('Product not found');
    if (row.inKontor !== null) throw fromKontor();
  }

  /**
   * Waits for other image changes to the product, so positions stay
   * unique. `editable`: refuse a product from Kontor (409).
   */
  private async lockProduct(tx: Tx, productId: string, editable: boolean) {
    const [row] = await tx
      .select({ inKontor: products.inKontor })
      .from(products)
      .where(eq(products.id, productId))
      .for('update');
    if (!row) throw new NotFoundException('Product not found');
    if (editable && row.inKontor !== null) throw fromKontor();
  }

  /** The next position, or 409 when the product has the most images. */
  private async assertRoom(db: Db | Tx, productId: string): Promise<number> {
    const [{ total }] = await db
      .select({ total: count() })
      .from(productImages)
      .where(eq(productImages.productId, productId));
    if (total >= PRODUCT_IMAGE_MAX) {
      throw new ConflictException(
        `A product can have up to ${PRODUCT_IMAGE_MAX} images`,
      );
    }
    return total;
  }

  private async deleteFiles(keys: string[]) {
    try {
      await this.disk.delete(keys);
    } catch (error) {
      this.logger.error(
        `Could not delete ${keys.join(', ')}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private toImage(row: ProductImageRow): ProductImage {
    return {
      id: row.id,
      url: this.disk.url(row.key),
      thumbnailUrl: this.disk.url(row.thumbnailKey),
      alt: row.alt,
      contentType: row.contentType as ProductImageType,
      width: row.width,
      height: row.height,
      size: row.size,
    };
  }
}

function imageNotFound() {
  return new NotFoundException('Image not found');
}
