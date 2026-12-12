import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import type { Manufacturer } from '@ecomshop/shared';
import { asc, count, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { manufacturers, products, type ManufacturerRow } from '../db/schema.js';
import { prepareImage } from './image-processing.js';

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Keys are unique per upload, so their files never change. */
const CACHE_FOREVER = 'public, max-age=31536000, immutable';

/** A manufacturer as listManufacturers reads it: its picture's keys. */
export type ManufacturerListRow = Omit<Manufacturer, 'image'> & {
  imageKey: string | null;
  imageThumbnailKey: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
};

/**
 * Every manufacturer with how many products have it, by name (numbers by
 * value, Ä with A). Read by the list and by the Kontor sync.
 */
export async function listManufacturers(
  db: Db | Tx,
  id?: string,
): Promise<ManufacturerListRow[]> {
  return db
    .select({
      id: manufacturers.id,
      kontorId: manufacturers.kontorId,
      name: manufacturers.name,
      inKontor: manufacturers.inKontor,
      productCount: count(products.id),
      imageKey: manufacturers.imageKey,
      imageThumbnailKey: manufacturers.imageThumbnailKey,
      imageWidth: manufacturers.imageWidth,
      imageHeight: manufacturers.imageHeight,
    })
    .from(manufacturers)
    .leftJoin(products, eq(products.manufacturerId, manufacturers.id))
    .where(id === undefined ? undefined : eq(manufacturers.id, id))
    .groupBy(manufacturers.id)
    .orderBy(
      asc(sql`${manufacturers.name} collate "natural_de"`),
      asc(manufacturers.kontorId),
    );
}

/**
 * Waits for a manufacturer sync and holds it off until the transaction
 * ends. The sync takes it first, so a picture set meanwhile can't change
 * which manufacturers it deletes (one with a picture is kept).
 */
export async function lockManufacturerSync(tx: Tx): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('kontor-manufacturers'))`,
  );
}

/** The keys of a manufacturer's picture files, if it has one. */
export function manufacturerImageKeys(
  row: Pick<ManufacturerRow, 'imageKey' | 'imageThumbnailKey'>,
): string[] {
  return [row.imageKey, row.imageThumbnailKey].filter(
    (key): key is string => key !== null,
  );
}

/**
 * Manufacturers: the Kontor sync adds, renames and deletes them; here they
 * are read, and each may be given a picture.
 */
@Injectable()
export class ManufacturersService {
  private readonly logger = new Logger(ManufacturersService.name);

  constructor(
    @InjectDrizzle() private readonly db: Db,
    private readonly disk: StorageDisk,
  ) {}

  async list(): Promise<Manufacturer[]> {
    const rows = await listManufacturers(this.db);
    return rows.map((row) => this.toManufacturer(row));
  }

  async get(id: string): Promise<Manufacturer> {
    const [row] = await listManufacturers(this.db, id);
    if (!row) throw manufacturerNotFound();
    return this.toManufacturer(row);
  }

  /**
   * Sets or replaces the manufacturer's picture (checked and resized like
   * a product image); the old files are deleted after.
   */
  async setImage(id: string, file: Buffer): Promise<Manufacturer> {
    await this.get(id); // fail fast, before the work
    const image = await prepareImage(file);
    const name = crypto.randomUUID();
    const key = `manufacturers/${id}/${name}.${image.extension}`;
    const thumbnailKey = `manufacturers/${id}/${name}-thumb.webp`;
    await this.disk.put(key, image.original, {
      contentType: image.contentType,
      cacheControl: CACHE_FOREVER,
    });
    let old: ManufacturerRow;
    try {
      await this.disk.put(thumbnailKey, image.thumbnail, {
        contentType: 'image/webp',
        cacheControl: CACHE_FOREVER,
      });
      old = await this.db.transaction(async (tx) => {
        await lockManufacturerSync(tx);
        const row = await this.lock(tx, id);
        await tx
          .update(manufacturers)
          .set({
            imageKey: key,
            imageThumbnailKey: thumbnailKey,
            imageWidth: image.width,
            imageHeight: image.height,
          })
          .where(eq(manufacturers.id, id));
        return row;
      });
    } catch (error) {
      await this.deleteFiles([key, thumbnailKey]);
      throw error;
    }
    await this.deleteFiles(manufacturerImageKeys(old));
    return this.get(id);
  }

  /** Takes the picture away (nothing to do if there is none). */
  async removeImage(id: string): Promise<void> {
    const old = await this.db.transaction(async (tx) => {
      await lockManufacturerSync(tx);
      const row = await this.lock(tx, id);
      await tx
        .update(manufacturers)
        .set({
          imageKey: null,
          imageThumbnailKey: null,
          imageWidth: null,
          imageHeight: null,
        })
        .where(eq(manufacturers.id, id));
      return row;
    });
    await this.deleteFiles(manufacturerImageKeys(old));
  }

  private toManufacturer({
    imageKey,
    imageThumbnailKey,
    imageWidth,
    imageHeight,
    ...rest
  }: ManufacturerListRow): Manufacturer {
    return {
      ...rest,
      image:
        imageKey && imageThumbnailKey && imageWidth && imageHeight
          ? {
              url: this.disk.url(imageKey),
              thumbnailUrl: this.disk.url(imageThumbnailKey),
              width: imageWidth,
              height: imageHeight,
            }
          : null,
    };
  }

  /** The manufacturer, locked against other picture changes and the sync. */
  private async lock(tx: Tx, id: string): Promise<ManufacturerRow> {
    const [row] = await tx
      .select()
      .from(manufacturers)
      .where(eq(manufacturers.id, id))
      .for('update');
    if (!row) throw manufacturerNotFound();
    return row;
  }

  /** After the commit: a failure leaves unused files, not a broken image. */
  private async deleteFiles(keys: string[]) {
    if (keys.length === 0) return;
    try {
      await this.disk.delete(keys);
    } catch (error) {
      this.logger.error(
        `Could not delete ${keys.join(', ')}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

function manufacturerNotFound() {
  return new NotFoundException('Manufacturer not found');
}
