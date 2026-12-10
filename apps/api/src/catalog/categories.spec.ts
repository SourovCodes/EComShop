import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import sharp from 'sharp';
import type { CategoryInputData, Category } from '@ecomshop/shared';
import { inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  categories,
  productCategories,
  products,
  shops,
} from '../db/schema.js';
import { CategoriesService } from './categories.service.js';
import { ProductsService } from './products.service.js';
import { ShopsService } from './shops.service.js';

// Needs a real PostgreSQL, like catalog.spec.ts.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
const key = (url: string) => url.replace('https://media.test/', '');
const picture = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#36c' } })
    .png()
    .toBuffer();

describe.skipIf(!url)('categories (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let service: CategoriesService;
  let shopsService: ShopsService;
  let productsService: ProductsService;
  const shopIds: string[] = [];
  const productIds: string[] = [];
  let shopCount = 0;

  const newShop = async () => {
    const n = ++shopCount;
    const shop = await shopsService.create({
      name: `Category test ${n}`,
      type: 'b2c',
      domain: `cat-${n}-${run}.example.ch`,
      paymentMethods: ['invoice'],
      headerVariant: 'default',
      footerVariant: 'default',
    });
    shopIds.push(shop.id);
    return shop.id;
  };
  const input = (
    name: string,
    parentId: string | null = null,
    slug = name.toLowerCase(),
  ): CategoryInputData => ({ name, slug, parentId, active: true });
  const names = (list: Category[], parentId: string | null) =>
    list
      .filter((c) => c.parentId === parentId)
      .map((c) => `${c.position}:${c.name}`);

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    service = new CategoriesService(db, disk);
    shopsService = new ShopsService(db);
    productsService = new ProductsService(
      db,
      new InMemoryDisk({ publicUrl: 'https://media.test' }),
    );
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productCategories)
        .where(inArray(productCategories.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    if (shopIds.length) {
      // One statement: the parent links are checked at its end.
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('builds a tree, each level numbered from 0', async () => {
    const shopId = await newShop();
    const maths = await service.create(shopId, input('Mathe'));
    const games = await service.create(shopId, input('Spiele'));
    const geo = await service.create(shopId, input('Geometrie', maths.id));
    await service.create(shopId, input('Algebra', maths.id));

    const list = await service.list(shopId);
    expect(names(list, null)).toEqual(['0:Mathe', '1:Spiele']);
    expect(names(list, maths.id)).toEqual(['0:Geometrie', '1:Algebra']);
    expect(list.find((c) => c.id === maths.id)).toMatchObject({
      childCount: 2,
      productCount: 0,
      shopId,
    });
    expect(games.position).toBe(1);
    expect(geo).toMatchObject({ parentId: maths.id, slug: 'geometrie' });
  });

  it('keeps slugs unique per level, top level included', async () => {
    const shopId = await newShop();
    const a = await service.create(shopId, input('A', null, 'sets'));
    await expect(
      service.create(shopId, input('B', null, 'sets')),
    ).rejects.toThrow(ConflictException);
    // The same slug under another parent, or in another shop, is fine.
    await service.create(shopId, input('C', a.id, 'sets'));
    await service.create(await newShop(), input('D', null, 'sets'));
  });

  it('refuses parents from another shop and loops', async () => {
    const shopId = await newShop();
    const other = await service.create(await newShop(), input('Other'));
    await expect(service.create(shopId, input('X', other.id))).rejects.toThrow(
      BadRequestException,
    );

    const top = await service.create(shopId, input('Top'));
    const mid = await service.create(shopId, input('Mid', top.id));
    const low = await service.create(shopId, input('Low', mid.id));
    for (const parentId of [top.id, low.id]) {
      await expect(
        service.update(shopId, top.id, input('Top', parentId)),
      ).rejects.toThrow(BadRequestException);
    }
  });

  it('moves a category to the end of its new level, closing the gap', async () => {
    const shopId = await newShop();
    const [a, b, c] = [
      await service.create(shopId, input('A')),
      await service.create(shopId, input('B')),
      await service.create(shopId, input('C')),
    ];
    await service.create(shopId, input('C1', c.id));

    const moved = await service.update(shopId, a.id, {
      ...input('A2', c.id, 'a2'),
      active: false,
    });
    expect(moved).toMatchObject({
      parentId: c.id,
      position: 1,
      name: 'A2',
      active: false,
    });
    const list = await service.list(shopId);
    expect(names(list, null)).toEqual(['0:B', '1:C']);
    expect(names(list, c.id)).toEqual(['0:C1', '1:A2']);
    expect((await service.get(shopId, b.id)).position).toBe(0);
  });

  it('reorders one level, refusing an incomplete list', async () => {
    const shopId = await newShop();
    const top = await service.create(shopId, input('Top'));
    const [a, b, c] = [
      await service.create(shopId, input('A', top.id)),
      await service.create(shopId, input('B', top.id)),
      await service.create(shopId, input('C', top.id)),
    ];
    const list = await service.reorder(shopId, {
      parentId: top.id,
      ids: [c.id, a.id, b.id],
    });
    expect(names(list, top.id)).toEqual(['0:C', '1:A', '2:B']);
    await expect(
      service.reorder(shopId, { parentId: top.id, ids: [c.id, a.id] }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.reorder(shopId, { parentId: null, ids: [a.id] }),
    ).rejects.toThrow(BadRequestException);
    // A parent from another shop.
    const elsewhere = await service.create(await newShop(), input('Else'));
    await expect(
      service.reorder(shopId, { parentId: elsewhere.id, ids: [] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('deletes only empty categories', async () => {
    const shopId = await newShop();
    const [a, b, c] = [
      await service.create(shopId, input('A')),
      await service.create(shopId, input('B')),
      await service.create(shopId, input('C')),
    ];
    const child = await service.create(shopId, input('A1', a.id));
    await expect(service.remove(shopId, a.id)).rejects.toThrow(
      'It has 1 subcategory',
    );

    const product = await productsService.create({
      sku: `CAT-${run}`.toUpperCase(),
      name: { b2c: 'In a category', b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: false,
    });
    productIds.push(product.id);
    await db
      .insert(productCategories)
      .values({ productId: product.id, categoryId: b.id });
    expect((await service.get(shopId, b.id)).productCount).toBe(1);
    await expect(service.remove(shopId, b.id)).rejects.toThrow(
      'It has 1 product in it',
    );

    await service.remove(shopId, child.id);
    await service.remove(shopId, a.id);
    expect(names(await service.list(shopId), null)).toEqual(['0:B', '1:C']);
    expect((await service.get(shopId, c.id)).position).toBe(1);
  });

  it('answers 409, not 500, when a product is put in during the delete', async () => {
    const shopId = await newShop();
    const category = await service.create(shopId, input('Racy'));
    const product = await productsService.create({
      sku: `RACE-${run}`.toUpperCase(),
      name: { b2c: 'Racing in', b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: false,
    });
    productIds.push(product.id);
    // Another connection links it but hasn't committed: the delete's check
    // sees no product, then its DELETE waits for that link and fails.
    const other = await pool.connect();
    try {
      await other.query('begin');
      await other.query(
        'insert into product_categories (product_id, category_id) values ($1, $2)',
        [product.id, category.id],
      );
      const removing = service.remove(shopId, category.id);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await other.query('commit');
      await expect(removing).rejects.toThrow('It has products in it now');
    } finally {
      other.release();
    }
  });

  it('sets, replaces and removes a picture, deleting old files', async () => {
    const shopId = await newShop();
    const category = await service.create(shopId, input('Pictured'));
    expect(category.image).toBeNull();

    const first = await service.setImage(
      shopId,
      category.id,
      await picture(800, 400),
    );
    expect(first.image).toMatchObject({ width: 800, height: 400 });
    const firstKeys = [first.image!.url, first.image!.thumbnailUrl].map(key);
    expect(firstKeys[0]).toMatch(
      new RegExp(`^categories/${category.id}/[0-9a-f-]+\\.png$`),
    );
    expect(firstKeys[1]).toMatch(/-thumb\.webp$/);
    for (const each of firstKeys) expect(await disk.exists(each)).toBe(true);
    // The list carries it too.
    expect(
      (await service.list(shopId)).find((c) => c.id === category.id)?.image,
    ).toEqual(first.image);

    const second = await service.setImage(
      shopId,
      category.id,
      await picture(300, 600),
    );
    expect(second.image).toMatchObject({ width: 300, height: 600 });
    for (const each of firstKeys) expect(await disk.exists(each)).toBe(false);

    await service.removeImage(shopId, category.id);
    expect((await service.get(shopId, category.id)).image).toBeNull();
    expect(await disk.exists(key(second.image!.url))).toBe(false);
    // Again: nothing to do.
    await service.removeImage(shopId, category.id);
  });

  it('refuses a file that is not an image, keeping the old one', async () => {
    const shopId = await newShop();
    const category = await service.create(shopId, input('Kept'));
    const set = await service.setImage(
      shopId,
      category.id,
      await picture(50, 50),
    );
    await expect(
      service.setImage(shopId, category.id, Buffer.from('not an image')),
    ).rejects.toThrow(UnsupportedMediaTypeException);
    expect((await service.get(shopId, category.id)).image).toEqual(set.image);
  });

  it("deletes a category's picture files with it", async () => {
    const shopId = await newShop();
    const category = await service.create(shopId, input('Gone'));
    const set = await service.setImage(
      shopId,
      category.id,
      await picture(50, 50),
    );
    await service.remove(shopId, category.id);
    expect(await disk.exists(key(set.image!.url))).toBe(false);
    expect(await disk.exists(key(set.image!.thumbnailUrl))).toBe(false);
  });

  it('deletes the picture set while the delete was running', async () => {
    const shopId = await newShop();
    const category = await service.create(shopId, input('Racing picture'));
    const newKey = `categories/${category.id}/new.png`;
    const newThumb = `categories/${category.id}/new-thumb.webp`;
    await disk.put(newKey, Buffer.from('new'));
    await disk.put(newThumb, Buffer.from('new'));
    // Another connection sets a picture, not committed yet: the delete reads
    // the row without it, then its DELETE waits for that change.
    const other = await pool.connect();
    try {
      await other.query('begin');
      await other.query(
        `update categories set image_key = $1, image_thumbnail_key = $2,
           image_width = 1, image_height = 1 where id = $3`,
        [newKey, newThumb, category.id],
      );
      const removing = service.remove(shopId, category.id);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await other.query('commit');
      await removing;
    } finally {
      other.release();
    }
    expect(await disk.exists(newKey)).toBe(false);
    expect(await disk.exists(newThumb)).toBe(false);
  });

  it("answers 404 for another shop's category or an unknown shop", async () => {
    const shopId = await newShop();
    const mine = await service.create(shopId, input('Mine'));
    const otherShop = await newShop();
    await expect(service.get(otherShop, mine.id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.update(otherShop, mine.id, input('X')),
    ).rejects.toThrow(NotFoundException);
    await expect(service.remove(otherShop, mine.id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.setImage(otherShop, mine.id, await picture(10, 10)),
    ).rejects.toThrow(NotFoundException);
    await expect(service.removeImage(otherShop, mine.id)).rejects.toThrow(
      NotFoundException,
    );
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(service.list(missing)).rejects.toThrow(NotFoundException);
    await expect(service.create(missing, input('X'))).rejects.toThrow(
      NotFoundException,
    );
  });
});
