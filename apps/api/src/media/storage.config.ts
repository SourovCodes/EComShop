import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/** The R2 bucket uploads went to before they moved onto the server. */
const DEFAULT_R2_BUCKET = 'ecomshop-media';

/**
 * Where uploaded files go: a folder on the server, served by MediaController
 * at /media. In production MEDIA_ROOT is a Docker volume (so uploads survive
 * redeploys) and MEDIA_URL the API's public /media address; in development
 * the folder is apps/api/storage.
 */
export function storageOptions(config: ConfigService): StorageModuleOptions {
  const production = config.get<string>('NODE_ENV') === 'production';
  const root = config.get<string>('MEDIA_ROOT');
  const publicUrl = config.get<string>('MEDIA_URL');
  if (production && (!root || !publicUrl)) {
    // A folder inside the container would lose every upload on redeploy.
    throw new Error('Set MEDIA_ROOT (a volume) and MEDIA_URL to store uploads');
  }
  if (production) {
    // Explains StorageModule's warning that follows ("Use S3Disk in
    // production, unless the root is a persistent volume"): it is one.
    new Logger('Storage').log(
      `Uploaded files are kept in ${root}, the media volume; the warning about LocalDisk is expected`,
    );
  }
  const port = config.get<string>('PORT') || '4000';
  return {
    disks: {
      media: new LocalDisk({
        root: root || localRoot(),
        publicUrl: publicUrl || `http://localhost:${port}/media`,
      }),
    },
  };
}

/**
 * The R2 bucket uploads used to go to, while its keys are still set, so
 * the files stored there can be copied onto the server (R2CopyService).
 */
export function r2Disk(config: ConfigService): S3Disk | null {
  const endpoint = config.get<string>('R2_ENDPOINT');
  if (!endpoint) return null;
  return new S3Disk({
    endpoint,
    region: 'auto',
    // endpoint/bucket/key: R2 takes it on every endpoint, the EU
    // jurisdiction's included.
    forcePathStyle: true,
    bucket: config.get<string>('R2_BUCKET') || DEFAULT_R2_BUCKET,
    credentials: {
      accessKeyId: config.getOrThrow<string>('R2_ACCESS_KEY_ID'),
      secretAccessKey: config.getOrThrow<string>('R2_SECRET_ACCESS_KEY'),
    },
    timeout: '60s',
  });
}

/** apps/api/storage, from src/media or dist/media. */
function localRoot(): string {
  return join(import.meta.dirname, '..', '..', 'storage');
}
