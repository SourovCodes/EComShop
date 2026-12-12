import { InMemoryDisk, type StorageDisk } from '@nestjs/storage';
import { copyMissing } from './copy-missing.js';

describe('copyMissing', () => {
  it('copies only what the target lacks, keeping type and cache header', async () => {
    const source = new InMemoryDisk();
    const target = new InMemoryDisk();
    await source.put('products/a/1.jpg', Buffer.from('one'), {
      contentType: 'image/jpeg',
      cacheControl: 'public, max-age=31536000, immutable',
    });
    await source.put('products/a/2.png', Buffer.from('two'));
    await target.put('products/a/2.png', Buffer.from('kept'));

    const done: number[] = [];
    const result = await copyMissing(
      source,
      target,
      ['products/a/1.jpg', 'products/a/2.png', 'products/a/3.webp'],
      { onProgress: (n) => done.push(n) },
    );

    expect(result).toEqual({
      copied: ['products/a/1.jpg'],
      present: 1,
      missing: ['products/a/3.webp'],
      failed: [],
    });
    expect(done).toEqual([1, 2, 3]);
    expect((await target.getBuffer('products/a/1.jpg')).toString()).toBe('one');
    const copied = await target.stat('products/a/1.jpg');
    expect(copied.contentType).toBe('image/jpeg');
    expect(copied.cacheControl).toBe('public, max-age=31536000, immutable');
    // Not overwritten from the source.
    expect((await target.getBuffer('products/a/2.png')).toString()).toBe(
      'kept',
    );
  });

  it('reports a failing source and carries on with the rest', async () => {
    const source = new InMemoryDisk();
    await source.put('ok.jpg', Buffer.from('ok'));
    const flaky = Object.create(source) as StorageDisk;
    flaky.get = (key, options) =>
      key === 'down.jpg'
        ? Promise.reject(new Error('no answer'))
        : source.get(key, options);
    const target = new InMemoryDisk();

    const result = await copyMissing(flaky, target, ['down.jpg', 'ok.jpg'], {
      concurrency: 1,
    });

    expect(result.copied).toEqual(['ok.jpg']);
    expect(result.failed).toEqual([{ key: 'down.jpg', error: 'no answer' }]);
    expect(await target.exists('ok.jpg')).toBe(true);
  });

  it('runs again without copying anything twice', async () => {
    const source = new InMemoryDisk();
    const target = new InMemoryDisk();
    await source.put('a.jpg', Buffer.from('a'));
    await copyMissing(source, target, ['a.jpg']);
    expect(await copyMissing(source, target, ['a.jpg'])).toMatchObject({
      copied: [],
      present: 1,
    });
  });
});
