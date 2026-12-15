import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import {
  PRODUCT_IMAGE_DECODE_MAX_PIXELS,
  PRODUCT_IMAGE_MAX,
  PRODUCT_IMAGE_MAX_PIXELS,
  PRODUCT_IMAGE_SVG_MAX_BYTES,
  PRODUCT_IMAGE_SVG_SIZE,
  productListQuerySchema,
  type ProductInputData,
} from '@ecomshop/shared';
import { inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import sharp from 'sharp';
import { productImages, products } from '../db/schema.js';
import { limiter } from './limiter.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductsService } from './products.service.js';

// Needs a real PostgreSQL, like catalog.spec.ts; files go to memory.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);

// Some tests make and decode pictures of 100 million pixels and more,
// which takes longer than Vitest's 5 s on a small machine (CI's runner).
vi.setConfig({ testTimeout: 60_000 });

const picture = (
  width: number,
  height: number,
  format: 'png' | 'jpeg' | 'webp' | 'gif' = 'png',
) =>
  sharp({
    create: { width, height, channels: 3, background: '#c33' },
  })
    .toFormat(format)
    .toBuffer();

describe.skipIf(!url)('product images (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let images: ProductImagesService;
  let productsService: ProductsService;
  const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
  const storedKey = (url: string) => url.replace('https://media.test/', '');
  const productIds: string[] = [];
  let count = 0;

  const newProduct = async () => {
    const sku = `IMG-${run}-${++count}`.toUpperCase();
    const input: ProductInputData = {
      sku,
      name: { b2c: `Image test ${sku}`, b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: false,
      categoryIds: [],
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
    };
    const created = await productsService.create(input);
    productIds.push(created.id);
    return created;
  };

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    images = new ProductImagesService(db, disk);
    productsService = new ProductsService(db, disk);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productImages)
        .where(inArray(productImages.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    await pool.end();
  });

  it('stores the original and a 320px WebP thumbnail', async () => {
    const product = await newProduct();
    const file = await picture(800, 400);
    const image = await images.add(product.id, file);

    expect(image).toMatchObject({
      contentType: 'image/png',
      width: 800,
      height: 400,
      size: file.length,
      alt: '',
    });
    expect(image.url).toMatch(
      new RegExp(`^https://media.test/products/${product.id}/.+\\.png$`),
    );
    const key = (u: string) => u.replace('https://media.test/', '');
    expect(
      Buffer.compare(await disk.getBuffer(storedKey(image.url)), file),
    ).toBe(0);
    const thumb = await sharp(
      await disk.getBuffer(key(image.thumbnailUrl)),
    ).metadata();
    expect(thumb).toMatchObject({ format: 'webp', width: 320, height: 160 });
  });

  it('reads the size as shown for rotated photos', async () => {
    const product = await newProduct();
    // 300×200 stored, EXIF says "turn 90°": shown as 200×300.
    const file = await sharp({
      create: { width: 300, height: 200, channels: 3, background: '#39c' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const image = await images.add(product.id, file);
    expect(image).toMatchObject({
      contentType: 'image/jpeg',
      width: 200,
      height: 300,
    });
  });

  it('refuses files that are not JPEG, PNG or WebP images', async () => {
    const product = await newProduct();
    await expect(
      images.add(product.id, Buffer.from('not a picture')),
    ).rejects.toThrow(UnsupportedMediaTypeException);
    await expect(
      images.add(product.id, await picture(10, 10, 'gif')),
    ).rejects.toThrow(UnsupportedMediaTypeException);
    expect(await images.list(product.id)).toEqual([]);
  });

  it('scales images with too many pixels down to just fit, same shape', async () => {
    const product = await newProduct();
    // One colour compresses to almost nothing; decoded it's 120 MP.
    const file = await sharp({
      create: {
        width: 12_000,
        height: 10_000,
        channels: 3,
        background: '#fff',
      },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    const image = await images.add(product.id, file);
    expect(image.contentType).toBe('image/png');
    expect(image.width * image.height).toBeLessThanOrEqual(
      PRODUCT_IMAGE_MAX_PIXELS,
    );
    expect(image.width * image.height).toBeGreaterThan(
      PRODUCT_IMAGE_MAX_PIXELS * 0.99,
    );
    expect(image.width / image.height).toBeCloseTo(1.2, 2);
    const meta = await sharp(
      await disk.getBuffer(storedKey(image.url)),
    ).metadata();
    expect([meta.width, meta.height]).toEqual([image.width, image.height]);
  });

  it('refuses images past the decoding ceiling, however small the file', async () => {
    const product = await newProduct();
    const file = await sharp({
      create: {
        width: 20_000,
        height: Math.floor(PRODUCT_IMAGE_DECODE_MAX_PIXELS / 20_000) + 1,
        channels: 3,
        background: '#fff',
      },
      limitInputPixels: false,
    })
      .jpeg()
      .toBuffer();
    await expect(images.add(product.id, file)).rejects.toThrow(
      PayloadTooLargeException,
    );
  });

  it('turns an SVG into a PNG, PRODUCT_IMAGE_SVG_SIZE on its longer side', async () => {
    const product = await newProduct();
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="10" fill="#c33"/></svg>',
    );
    const image = await images.add(product.id, svg);
    expect(image).toMatchObject({
      contentType: 'image/png',
      width: PRODUCT_IMAGE_SVG_SIZE,
      height: PRODUCT_IMAGE_SVG_SIZE / 2,
    });
    expect(image.url).toMatch(/\.png$/);
    const stored = await sharp(
      await disk.getBuffer(storedKey(image.url)),
    ).metadata();
    // Transparency kept: the lower half of the drawing is empty.
    expect(stored).toMatchObject({ format: 'png', hasAlpha: true });
  });

  it('draws an SVG without its linked files or web addresses', async () => {
    const product = await newProduct();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="20">' +
        '<image href="file:///etc/hosts" width="40" height="20"/>' +
        '<image xlink:href="/etc/hosts" width="40" height="20"/>' +
        '<image href="http://127.0.0.1:9/x.png" width="40" height="20"/></svg>',
    );
    const image = await images.add(product.id, svg);
    const { data } = await sharp(await disk.getBuffer(storedKey(image.url)))
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Nothing drawn: every pixel stays transparent.
    expect(data.every((value, i) => i % 4 !== 3 || value === 0)).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    // XML entities nested to a billion characters ("billion laughs"):
    // libxml2 refuses the amplification.
    const bomb = Buffer.from(
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa">' +
        '<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;"><!ENTITY e "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;"><!ENTITY f "&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;"><!ENTITY g "&f;&f;&f;&f;&f;&f;&f;&f;&f;&f;">]>' +
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><text>&g;</text></svg>',
    );
    await expect(images.add(product.id, bomb)).rejects.toThrow(
      UnsupportedMediaTypeException,
    );
  });

  it('refuses SVGs over PRODUCT_IMAGE_SVG_MAX_BYTES', async () => {
    const product = await newProduct();
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><!--${'x'.repeat(PRODUCT_IMAGE_SVG_MAX_BYTES)}--></svg>`,
    );
    await expect(images.add(product.id, svg)).rejects.toThrow(
      PayloadTooLargeException,
    );
  });

  it('keeps a scaled-down palette PNG a palette PNG', async () => {
    const product = await newProduct();
    const file = await sharp({
      create: {
        width: 12_000,
        height: 10_000,
        channels: 3,
        background: '#39c',
      },
    })
      .png({ palette: true, compressionLevel: 9 })
      .toBuffer();
    const image = await images.add(product.id, file);
    const meta = await sharp(
      await disk.getBuffer(storedKey(image.url)),
    ).metadata();
    expect(meta).toMatchObject({ format: 'png', isPalette: true });
    expect(image.size).toBeLessThan(file.length * 4);
  });

  it('stores photos without their location data', async () => {
    const product = await newProduct();
    const file = await sharp({
      create: { width: 20, height: 10, channels: 3, background: '#39c' },
    })
      .withExif({ IFD0: { Copyright: 'HOME-47.37N-8.54E' } })
      .jpeg()
      .toBuffer();
    const image = await images.add(product.id, file);
    const stored = await disk.getBuffer(
      image.url.replace('https://media.test/', ''),
    );
    expect(stored.includes('HOME-47.37N')).toBe(false);
    expect(image.size).toBe(stored.length);
  });

  it(`keeps at most ${PRODUCT_IMAGE_MAX} images`, async () => {
    const product = await newProduct();
    const file = await picture(4, 4, 'webp');
    for (let i = 0; i < PRODUCT_IMAGE_MAX; i++) {
      await images.add(product.id, file);
    }
    await expect(images.add(product.id, file)).rejects.toThrow(
      ConflictException,
    );
    expect(await images.list(product.id)).toHaveLength(PRODUCT_IMAGE_MAX);
  });

  it('reorders, sets alt text and removes, files included', async () => {
    const product = await newProduct();
    const file = await picture(4, 4);
    const [a, b, c] = [
      await images.add(product.id, file),
      await images.add(product.id, file),
      await images.add(product.id, file),
    ];

    const reordered = await images.reorder(product.id, [c.id, a.id, b.id]);
    expect(reordered.map((i) => i.id)).toEqual([c.id, a.id, b.id]);
    await expect(images.reorder(product.id, [c.id, a.id])).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      images.reorder(product.id, [c.id, a.id, a.id]),
    ).rejects.toThrow(BadRequestException);

    expect((await images.setAlt(product.id, a.id, 'Front')).alt).toBe('Front');

    await images.remove(product.id, c.id);
    expect((await images.list(product.id)).map((i) => i.id)).toEqual([
      a.id,
      b.id,
    ]);
    const key = c.url.replace('https://media.test/', '');
    expect(await disk.exists(key)).toBe(false);
    // The next upload goes after the others.
    const d = await images.add(product.id, file);
    expect((await images.list(product.id)).map((i) => i.id)).toEqual([
      a.id,
      b.id,
      d.id,
    ]);
  });

  it("answers 404 for another product's image or an unknown product", async () => {
    const [one, other] = [await newProduct(), await newProduct()];
    const image = await images.add(one.id, await picture(4, 4));
    await expect(images.setAlt(other.id, image.id, 'x')).rejects.toThrow(
      NotFoundException,
    );
    await expect(images.remove(other.id, image.id)).rejects.toThrow(
      NotFoundException,
    );
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(images.list(missing)).rejects.toThrow(NotFoundException);
    await expect(images.add(missing, await picture(4, 4))).rejects.toThrow(
      NotFoundException,
    );
  });

  it('shows the main thumbnail in the products list', async () => {
    const product = await newProduct();
    const bare = await newProduct();
    const first = await images.add(product.id, await picture(4, 4));
    await images.add(product.id, await picture(4, 4));
    const page = await productsService.list(
      productListQuerySchema.parse({ q: `IMG-${run}`, limit: 100 }),
    );
    const byId = new Map(page.items.map((item) => [item.id, item]));
    expect(byId.get(product.id)?.thumbnailUrl).toBe(first.thumbnailUrl);
    expect(byId.get(bare.id)?.thumbnailUrl).toBeNull();
  });

  it('Kontor images: each step has its own limit, and a waiting upload holds up no download', async () => {
    const product = await newProduct();
    const file = await picture(40, 40, 'jpeg');
    let loading = 0;
    let mostLoading = 0;
    let loaded = 0;
    let uploading = 0;
    let mostUploading = 0;
    let allLoaded!: () => void;
    const everyDownloadDone = new Promise<void>((resolve) => {
      allLoaded = resolve;
    });
    const put = disk.put.bind(disk);
    // Uploads wait until every file is downloaded: if an upload kept its
    // download's place, the downloads after it could never start.
    const spy = vi.spyOn(disk, 'put').mockImplementation(async (...args) => {
      uploading++;
      mostUploading = Math.max(mostUploading, uploading);
      try {
        await everyDownloadDone;
        return await put(...args);
      } finally {
        uploading--;
      }
    });
    try {
      const result = await images.syncFromKontor(
        product.id,
        ['a.jpg', 'b.jpg', 'c.jpg'],
        async () => {
          loading++;
          mostLoading = Math.max(mostLoading, loading);
          await new Promise((resolve) => setTimeout(resolve, 5));
          loading--;
          if (++loaded === 3) allLoaded();
          return file;
        },
        { image: limiter(3), download: limiter(1), upload: limiter(1) },
      );
      expect(result.added).toBe(3);
    } finally {
      spy.mockRestore();
    }
    expect(mostLoading).toBe(1);
    // One image's upload at a time: its original and thumbnail together.
    expect(mostUploading).toBe(2);
  });

  it('Kontor images: at most `image` files are under way at once', async () => {
    const product = await newProduct();
    const file = await picture(40, 40, 'jpeg');
    const inFlight = limiter(2);
    let active = 0;
    let mostActive = 0;
    const result = await images.syncFromKontor(
      product.id,
      ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg'],
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        return file;
      },
      {
        image: (task) =>
          inFlight(async () => {
            active++;
            mostActive = Math.max(mostActive, active);
            try {
              return await task();
            } finally {
              active--;
            }
          }),
      },
    );
    expect(result.added).toBe(5);
    expect(mostActive).toBe(2);
  });

  it('Kontor images: a failed upload leaves no half-stored files', async () => {
    const product = await newProduct();
    const file = await picture(40, 40, 'jpeg');
    const put = disk.put.bind(disk);
    const spy = vi
      .spyOn(disk, 'put')
      .mockImplementation((key, ...rest) =>
        key.endsWith('-thumb.webp')
          ? Promise.reject(new Error('storage down'))
          : put(key, ...rest),
      );
    try {
      const result = await images.syncFromKontor(
        product.id,
        ['a.jpg', 'b.jpg'],
        async () => file,
      );
      expect(result.added).toBe(0);
      expect(result.failed.map((each) => each.file)).toEqual([
        'a.jpg',
        'b.jpg',
      ]);
    } finally {
      spy.mockRestore();
    }
    const left = [];
    for await (const entry of disk.listAll({
      prefix: `products/${product.id}/`,
    })) {
      left.push(entry);
    }
    expect(left).toEqual([]);
  });
});
