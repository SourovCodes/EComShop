import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { isNotNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { categories, productImages } from '../db/schema.js';
import { copyMissing } from './copy-missing.js';
import { r2Disk } from './storage.config.js';

/** How often the copy logs its progress, in files. */
const LOG_EVERY = 500;
/** Failed keys named in the log. */
const LOG_FAILED_MAX = 20;

/**
 * Uploads used to go to Cloudflare R2. While the R2 keys are still set
 * (R2_ENDPOINT…), each start copies the files the database refers to that
 * aren't on the server yet, in the background, and logs what it did. Once a
 * start logs that nothing was missing or failed, the keys can be removed.
 */
@Injectable()
export class R2CopyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(R2CopyService.name);

  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly disk: StorageDisk,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    const source = r2Disk(this.config);
    if (!source) return;
    // Not awaited: the API answers while the files are copied.
    this.copy(source).catch((error: unknown) => {
      this.logger.error(
        `Copying files from R2 stopped: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }

  private async copy(source: StorageDisk): Promise<void> {
    const keys = await this.keys();
    this.logger.log(`Copying files from R2: checking ${keys.length}`);
    const result = await copyMissing(source, this.disk, keys, {
      onProgress: (done) => {
        if (done % LOG_EVERY === 0) {
          this.logger.log(`Copying files from R2: ${done} of ${keys.length}`);
        }
      },
    });
    this.logger.log(
      `Copying files from R2 done: ${result.copied} copied, ${result.present} already here, ` +
        `${result.missing.length} not in R2 either, ${result.failed.length} failed` +
        (result.missing.length || result.failed.length
          ? ''
          : '. Every file is on the server; the R2 keys can be removed.'),
    );
    for (const key of result.missing.slice(0, LOG_FAILED_MAX)) {
      this.logger.warn(`Not in R2: ${key}`);
    }
    for (const { key, error } of result.failed.slice(0, LOG_FAILED_MAX)) {
      this.logger.warn(`Couldn't copy ${key}: ${error}`);
    }
  }

  /** Every file the database refers to: product and category images. */
  private async keys(): Promise<string[]> {
    const images = await this.db
      .select({ key: productImages.key, thumb: productImages.thumbnailKey })
      .from(productImages);
    const pictures = await this.db
      .select({ key: categories.imageKey, thumb: categories.imageThumbnailKey })
      .from(categories)
      .where(isNotNull(categories.imageKey));
    const keys = new Set<string>();
    for (const row of [...images, ...pictures]) {
      if (row.key) keys.add(row.key);
      if (row.thumb) keys.add(row.thumb);
    }
    return [...keys];
  }
}
