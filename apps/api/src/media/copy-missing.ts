import { StorageFileNotFoundError, type StorageDisk } from '@nestjs/storage';

export interface CopyMissingResult {
  /** Copied from the source. */
  copied: string[];
  /** Already in the target, left alone. */
  present: number;
  /** In neither: nothing to copy. */
  missing: string[];
  /** Copying failed (the source didn't answer, the disk is full…). */
  failed: { key: string; error: string }[];
}

export interface CopyMissingOptions {
  /** Files copied at once. Default 8. */
  concurrency?: number;
  /** Called after each key, with how many are done. */
  onProgress?: (done: number) => void;
}

/**
 * Copies each key the target doesn't have yet from the source, keeping its
 * content type and cache header. Keys the target has are left alone, so it
 * can run again and again: each time it copies only what's still missing.
 */
export async function copyMissing(
  source: StorageDisk,
  target: StorageDisk,
  keys: readonly string[],
  { concurrency = 8, onProgress }: CopyMissingOptions = {},
): Promise<CopyMissingResult> {
  const result: CopyMissingResult = {
    copied: [],
    present: 0,
    missing: [],
    failed: [],
  };
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < keys.length) {
      const key = keys[next++]!;
      try {
        if (await target.exists(key)) {
          result.present++;
        } else {
          const file = await source.get(key);
          await target.put(key, file.body, {
            contentType: file.contentType,
            cacheControl: file.cacheControl,
            contentLength: file.size,
          });
          result.copied.push(key);
        }
      } catch (error) {
        if (error instanceof StorageFileNotFoundError) {
          result.missing.push(key);
        } else {
          const message =
            error instanceof Error ? error.message : String(error);
          result.failed.push({ key, error: message });
        }
      }
      onProgress?.(++done);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, keys.length) }, worker),
  );
  return result;
}
