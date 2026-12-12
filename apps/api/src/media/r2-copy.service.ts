import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { isNotNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { categories, productImages } from '../db/schema.js';
import { copyMissing, type CopyMissingResult } from './copy-missing.js';
import { r2Disk } from './storage.config.js';

/** How often the copy logs its progress, in files. */
const LOG_EVERY = 500;
/** Failed keys named in the log. */
const LOG_FAILED_MAX = 20;
/**
 * Time between passes. Also how long after start a pass must begin before
 * it can say the R2 keys may go: by then the container this one replaced
 * (which still stored files in R2) has stopped.
 */
export const R2_COPY_RECHECK_MS = 10 * 60_000;

/** What one pass did: the copy, plus copies taken back. */
export interface R2CopyPass extends CopyMissingResult {
  /** Copied, then found no longer used (deleted meanwhile), and removed. */
  removed: string[];
}

/**
 * Uploads used to go to Cloudflare R2. While the R2 keys are still set
 * (R2_ENDPOINT…), the API copies the files the database refers to that
 * aren't on the server yet: at start, then every 10 minutes, in the
 * background, logging each pass. Once a pass that began 10 minutes or more
 * after start finds nothing to copy and nothing failing, it logs that the
 * keys can be removed and stops.
 */
@Injectable()
export class R2CopyService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(R2CopyService.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase,
    private readonly disk: StorageDisk,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    let source: StorageDisk | null;
    try {
      source = r2Disk(this.config);
    } catch (error) {
      // Only a helper for the move: bad settings mustn't stop the API.
      this.logger.error(
        `R2 settings can't be used, so no files are copied from R2: ${message(error)}`,
      );
      return;
    }
    if (!source) return;
    const startedAt = Date.now();
    const run = async (): Promise<void> => {
      const passStartedAt = Date.now();
      try {
        const pass = await this.pass(source);
        const settled = passStartedAt - startedAt >= R2_COPY_RECHECK_MS;
        if (settled && pass.copied.length === 0 && pass.failed.length === 0) {
          this.logger.log(
            'Every file is on the server; the R2 keys (R2_ENDPOINT, R2_ACCESS_KEY_ID, ' +
              'R2_SECRET_ACCESS_KEY) can be removed.',
          );
          return;
        }
      } catch (error) {
        this.logger.error(`Copying files from R2 stopped: ${message(error)}`);
      }
      if (this.stopped) return;
      this.timer = setTimeout(() => void run(), R2_COPY_RECHECK_MS);
      // Never keeps the process alive on its own.
      this.timer.unref();
    };
    // Not awaited: the API answers while the files are copied.
    void run();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  /**
   * Copies what's missing, then removes the copies of files the database
   * no longer refers to (deleted while the pass ran), and logs the result.
   */
  async pass(source: StorageDisk): Promise<R2CopyPass> {
    const keys = await this.keys();
    this.logger.log(`Copying files from R2: checking ${keys.length}`);
    const result = await copyMissing(source, this.disk, keys, {
      onProgress: (done) => {
        if (done % LOG_EVERY === 0) {
          this.logger.log(`Copying files from R2: ${done} of ${keys.length}`);
        }
      },
    });
    let removed: string[] = [];
    if (result.copied.length) {
      const current = new Set(await this.keys());
      removed = result.copied.filter((key) => !current.has(key));
      if (removed.length) await this.disk.delete(removed);
    }
    this.logger.log(
      `Copying files from R2 done: ${result.copied.length} copied` +
        (removed.length
          ? ` (${removed.length} removed again: no longer used)`
          : '') +
        `, ${result.present} already here, ${result.missing.length} not in R2 either, ` +
        `${result.failed.length} failed`,
    );
    for (const key of result.missing.slice(0, LOG_FAILED_MAX)) {
      this.logger.warn(`Not in R2: ${key}`);
    }
    for (const { key, error } of result.failed.slice(0, LOG_FAILED_MAX)) {
      this.logger.warn(`Couldn't copy ${key}: ${error}`);
    }
    return { ...result, removed };
  }

  /** Every file the database refers to: product and category images. */
  async keys(): Promise<string[]> {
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

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
