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
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { productImages, products, type ProductImageRow } from '../db/schema.js';
import { prepareImage } from './image-processing.js';

/** Keys are unique per upload, so their files never change. */
const CACHE_FOREVER = 'public, max-age=31536000, immutable';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * A product's images: the files in storage (R2), the order and alt texts in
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
    await this.assertProduct(this.db, productId);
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
        await this.lockProduct(tx, productId);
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
      await this.lockProduct(tx, productId);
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
      await this.lockProduct(tx, productId);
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

  private async assertProduct(db: Db | Tx, productId: string) {
    const [row] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId));
    if (!row) throw new NotFoundException('Product not found');
  }

  /** Waits for other image changes to the product, so positions stay unique. */
  private async lockProduct(tx: Tx, productId: string) {
    const [row] = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .for('update');
    if (!row) throw new NotFoundException('Product not found');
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
