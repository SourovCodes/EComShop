import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/** The bucket made for this shop (EU jurisdiction). */
const DEFAULT_BUCKET = 'ecomshop-media';
/** The bucket's public custom domain. */
const DEFAULT_MEDIA_URL = 'https://ecomshop-media.sourov.me';

/**
 * Where uploaded files go: Cloudflare R2 when R2_ENDPOINT is set (always in
 * production), else a folder on this computer (apps/api/storage), served
 * by MediaController at /media.
 */
export function storageOptions(config: ConfigService): StorageModuleOptions {
  const endpoint = config.get<string>('R2_ENDPOINT');
  if (endpoint) {
    return {
      disks: {
        media: new S3Disk({
          endpoint,
          region: 'auto',
          // endpoint/bucket/key: R2 takes it on every endpoint, the EU
          // jurisdiction's included.
          forcePathStyle: true,
          bucket: config.get<string>('R2_BUCKET') || DEFAULT_BUCKET,
          publicUrl: config.get<string>('MEDIA_URL') || DEFAULT_MEDIA_URL,
          credentials: {
            accessKeyId: config.getOrThrow<string>('R2_ACCESS_KEY_ID'),
            secretAccessKey: config.getOrThrow<string>('R2_SECRET_ACCESS_KEY'),
          },
        }),
      },
    };
  }
  if (config.get<string>('NODE_ENV') === 'production') {
    // A folder inside the container would lose every upload on redeploy.
    throw new Error('Set R2_ENDPOINT (and the R2 keys) to store uploads');
  }
  const port = config.get<string>('PORT') || '4000';
  return {
    disks: {
      media: new LocalDisk({
        root: config.get<string>('MEDIA_ROOT') || localRoot(),
        publicUrl:
          config.get<string>('MEDIA_URL') || `http://localhost:${port}/media`,
      }),
    },
  };
}

/** apps/api/storage, from src/media or dist/media. */
function localRoot(): string {
  return join(import.meta.dirname, '..', '..', 'storage');
}
