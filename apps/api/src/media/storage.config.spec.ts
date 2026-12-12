import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk } from '@nestjs/storage';
import { r2Disk, storageOptions } from './storage.config.js';

describe('storageOptions', () => {
  let root: string;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'media-'));
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('refuses production without a folder and a public address', () => {
    for (const env of [
      { NODE_ENV: 'production' },
      { NODE_ENV: 'production', MEDIA_ROOT: root },
      { NODE_ENV: 'production', MEDIA_URL: 'https://api.test/media' },
    ]) {
      expect(() => storageOptions(new ConfigService(env))).toThrow(
        /MEDIA_ROOT/,
      );
    }
  });

  it('stores in MEDIA_ROOT and links to MEDIA_URL in production', () => {
    const { disks } = storageOptions(
      new ConfigService({
        NODE_ENV: 'production',
        MEDIA_ROOT: root,
        MEDIA_URL: 'https://api.test/media',
      }),
    );
    expect(disks?.media).toBeInstanceOf(LocalDisk);
    expect(disks?.media?.url('products/a/b.jpg')).toBe(
      'https://api.test/media/products/a/b.jpg',
    );
  });

  it('links to the local API in development', () => {
    const { disks } = storageOptions(
      new ConfigService({ MEDIA_ROOT: root, PORT: '4321' }),
    );
    expect(disks?.media?.url('a.jpg')).toBe(
      'http://localhost:4321/media/a.jpg',
    );
  });
});

describe('r2Disk', () => {
  it('is null without R2_ENDPOINT', () => {
    expect(r2Disk(new ConfigService({}))).toBeNull();
  });

  it('reads the old bucket with the R2 keys', () => {
    const disk = r2Disk(
      new ConfigService({
        R2_ENDPOINT: 'https://account.eu.r2.cloudflarestorage.com',
        R2_ACCESS_KEY_ID: 'id',
        R2_SECRET_ACCESS_KEY: 'secret',
      }),
    );
    expect(disk).toBeInstanceOf(S3Disk);
  });

  it('throws on a missing key (R2CopyService catches it)', () => {
    expect(() =>
      r2Disk(
        new ConfigService({
          R2_ENDPOINT: 'https://account.eu.r2.cloudflarestorage.com',
        }),
      ),
    ).toThrow(/R2_ACCESS_KEY_ID/);
  });
});
