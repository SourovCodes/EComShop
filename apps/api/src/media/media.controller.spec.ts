import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { InMemoryDisk, StorageDisk } from '@nestjs/storage';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { MediaController } from './media.controller.js';

describe('MediaController', () => {
  let app: INestApplication<App>;
  const disk = new InMemoryDisk({ publicUrl: 'https://api.test/media' });

  beforeAll(async () => {
    await disk.put('products/p/i.png', Buffer.from('png'), {
      contentType: 'image/png',
    });
    const moduleRef = await Test.createTestingModule({
      controllers: [MediaController],
      providers: [{ provide: StorageDisk, useValue: disk }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves a stored file inline, cached for a year', async () => {
    const res = await request(app.getHttpServer())
      .get('/media/products/p/i.png')
      .expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toMatch(/^inline/);
    expect(res.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
  });

  it('answers 404 that no cache keeps for a missing file', async () => {
    const res = await request(app.getHttpServer())
      .get('/media/products/p/later.png')
      .expect(404);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it("hides the disk's own files", async () => {
    await request(app.getHttpServer())
      .get('/media/.nest-storage/meta/x')
      .expect(404);
    await request(app.getHttpServer())
      .get('/media/products/../products/p/i.png')
      .expect(404);
  });
});
