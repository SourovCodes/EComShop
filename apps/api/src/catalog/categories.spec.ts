import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import sharp from 'sharp';
import {
  CATEGORY_MAX,
  type CategoryInputData,
  type Category,
} from '@ecomshop/shared';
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
import { CategoryProductsService } from './category-products.service.js';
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
  let categoryProducts: CategoryProductsService;
  const shopIds: string[] = [];
  const productIds: string[] = [];
  let shopCount = 0;

  const newShop = async (type: 'b2c' | 'b2b' | 'edu' = 'b2c') => {
    const n = ++shopCount;
    const shop = await shopsService.create({
      name: `Category test ${n}`,
      type,
      domain: `cat-${n}-${run}.example.ch`,
      kontorShopId: null,
      key: null,
      email: null,
      shippingFee: null,
      freeShippingFrom: null,
      paymentMethods: ['invoice'],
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
    categoryProducts = new CategoryProductsService(db, disk);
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

  it('arranges the whole tree at once: new parents, depths and order', async () => {
    const shopId = await newShop();
    const a = await service.create(shopId, input('A'));
    const b = await service.create(shopId, input('B'));
    const a1 = await service.create(shopId, input('A1', a.id));
    const a2 = await service.create(shopId, input('A2', a.id));

    // B goes under A1 (a level down), A2 to the top, before A.
    const list = await service.arrange(shopId, {
      items: [
        { id: a2.id, parentId: null },
        { id: a.id, parentId: null },
        { id: a1.id, parentId: a.id },
        { id: b.id, parentId: a1.id },
      ],
    });
    expect(names(list, null)).toEqual(['0:A2', '1:A']);
    expect(names(list, a.id)).toEqual(['0:A1']);
    expect(names(list, a1.id)).toEqual(['0:B']);
  });

  it('swaps two same-slug categories between parents', async () => {
    const shopId = await newShop();
    const a = await service.create(shopId, input('A'));
    const b = await service.create(shopId, input('B'));
    const x1 = await service.create(shopId, input('X1', a.id, 'x'));
    const x2 = await service.create(shopId, input('X2', b.id, 'x'));

    // Each "x" goes to the other parent: never two under one at a time.
    const list = await service.arrange(shopId, {
      items: [
        { id: a.id, parentId: null },
        { id: x2.id, parentId: a.id },
        { id: b.id, parentId: null },
        { id: x1.id, parentId: b.id },
      ],
    });
    expect(names(list, a.id)).toEqual(['0:X2']);
    expect(names(list, b.id)).toEqual(['0:X1']);
  });

  it('refuses a bad tree and a slug clash, changing nothing', async () => {
    const shopId = await newShop();
    const a = await service.create(shopId, input('A'));
    const b = await service.create(shopId, input('B'));
    const x1 = await service.create(shopId, input('X1', a.id, 'x'));
    const x2 = await service.create(shopId, input('X2', b.id, 'x'));
    const before = await service.list(shopId);
    const all = (items: { id: string; parentId: string | null }[]) =>
      service.arrange(shopId, { items });

    // One left out; one twice; a child before its parent; a loop.
    await expect(
      all([
        { id: a.id, parentId: null },
        { id: b.id, parentId: null },
        { id: x1.id, parentId: a.id },
      ]),
    ).rejects.toThrow(BadRequestException);
    await expect(
      all([
        { id: a.id, parentId: null },
        { id: a.id, parentId: null },
        { id: b.id, parentId: null },
        { id: x1.id, parentId: a.id },
        { id: x2.id, parentId: b.id },
      ]),
    ).rejects.toThrow(BadRequestException);
    await expect(
      all([
        { id: x1.id, parentId: a.id },
        { id: a.id, parentId: null },
        { id: b.id, parentId: null },
        { id: x2.id, parentId: b.id },
      ]),
    ).rejects.toThrow(BadRequestException);
    await expect(
      all([
        { id: a.id, parentId: x1.id },
        { id: x1.id, parentId: a.id },
        { id: b.id, parentId: null },
        { id: x2.id, parentId: b.id },
      ]),
    ).rejects.toThrow(BadRequestException);
    // Another shop's category as a parent.
    const other = await service.create(await newShop(), input('Other'));
    await expect(
      all([
        { id: a.id, parentId: other.id },
        { id: b.id, parentId: null },
        { id: x1.id, parentId: a.id },
        { id: x2.id, parentId: b.id },
      ]),
    ).rejects.toThrow(BadRequestException);
    // Both "x" under A.
    await expect(
      all([
        { id: a.id, parentId: null },
        { id: x1.id, parentId: a.id },
        { id: x2.id, parentId: a.id },
        { id: b.id, parentId: null },
      ]),
    ).rejects.toThrow('“X1” and “X2” would have the same address under “A”');

    expect(await service.list(shopId)).toEqual(before);
  });

  it(`refuses a shop's category past ${CATEGORY_MAX}`, async () => {
    const shopId = await newShop();
    await db.insert(categories).values(
      Array.from({ length: CATEGORY_MAX - 1 }, (_, position) => ({
        shopId,
        parentId: null,
        position,
        name: `C${position}`,
        slug: `c-${position}`,
      })),
    );
    await service.create(shopId, input('Last'));
    await expect(service.create(shopId, input('Too many'))).rejects.toThrow(
      `at most ${CATEGORY_MAX} categories`,
    );
  });

  it('deletes a category with everything under it, keeping its products', async () => {
    const shopId = await newShop();
    const a = await service.create(shopId, input('A'));
    await service.create(shopId, input('B'));
    const c = await service.create(shopId, input('C'));
    const child = await service.create(shopId, input('A1', a.id));
    const grandchild = await service.create(shopId, input('A11', child.id));

    const product = await productsService.create({
      sku: `CAT-${run}`.toUpperCase(),
      name: { b2c: 'In a category', b2b: '', edu: '' },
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
    });
    productIds.push(product.id);
    await db.insert(productCategories).values([
      { productId: product.id, categoryId: a.id },
      { productId: product.id, categoryId: grandchild.id },
      { productId: product.id, categoryId: c.id },
    ]);

    await service.remove(shopId, a.id);
    expect(names(await service.list(shopId), null)).toEqual(['0:B', '1:C']);
    expect((await service.get(shopId, c.id)).position).toBe(1);
    // The product stays, in the categories that are left.
    expect((await productsService.get(product.id)).categoryIds).toEqual([c.id]);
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
      categoryIds: [],
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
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
      await expect(removing).rejects.toThrow(
        'A product was just put in it: try again',
      );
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

  it('deletes the pictures of the categories under a deleted one', async () => {
    const shopId = await newShop();
    const parent = await service.create(shopId, input('Parent'));
    const child = await service.create(shopId, input('Child', parent.id));
    const withPicture = await service.setImage(
      shopId,
      child.id,
      await picture(200, 200),
    );
    const keys = [withPicture.image!.url, withPicture.image!.thumbnailUrl].map(
      key,
    );
    await service.remove(shopId, parent.id);
    for (const each of keys) expect(await disk.exists(each)).toBe(false);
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

  let productCount = 0;
  const newProduct = async (
    name: { b2c?: string; b2b?: string; edu?: string },
    categoryIds: string[] = [],
  ) => {
    const product = await productsService.create({
      sku: `LINK-${run}-${++productCount}`.toUpperCase(),
      name: { b2c: '', b2b: '', edu: '', ...name },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: null, b2b: null, edu: null },
      stock: 0,
      active: true,
      categoryIds,
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
    });
    productIds.push(product.id);
    return product;
  };

  it("saves a product's categories with it, from several shops", async () => {
    const [shopA, shopB] = [await newShop(), await newShop()];
    const a = await service.create(shopA, input('A'));
    const b = await service.create(shopB, input('B'));
    const c = await service.create(shopB, input('C'));

    const product = await newProduct({ b2c: 'Linked' }, [b.id, a.id]);
    expect(product.categoryIds).toEqual([a.id, b.id].toSorted());
    expect((await productsService.get(product.id)).categoryIds).toEqual(
      [a.id, b.id].toSorted(),
    );
    expect((await service.get(shopA, a.id)).productCount).toBe(1);

    // Saving replaces the list: B out, C in.
    const { id: _id, ...fields } = await productsService.get(product.id);
    await productsService.update(product.id, {
      ...fields,
      categoryIds: [a.id, c.id],
      manufacturerId: null,
    });
    expect((await productsService.get(product.id)).categoryIds).toEqual(
      [a.id, c.id].toSorted(),
    );
    expect((await service.get(shopB, b.id)).productCount).toBe(0);

    // An unknown category: refused, nothing changed.
    await expect(
      productsService.update(product.id, {
        ...fields,
        categoryIds: ['00000000-0000-4000-8000-000000000000'],
        manufacturerId: null,
      }),
    ).rejects.toThrow(BadRequestException);
    expect((await productsService.get(product.id)).categoryIds).toEqual(
      [a.id, c.id].toSorted(),
    );
    // Deleting one of its categories takes it out of that one only.
    await service.remove(shopA, a.id);
    expect((await productsService.get(product.id)).categoryIds).toEqual([c.id]);
  });

  it("lists a category's products by its shop's titles, a page at a time", async () => {
    const shopId = await newShop('edu');
    const category = await service.create(shopId, input('Listed'));
    // The Edu title where there is one, else the first filled.
    const zebra = await newProduct({ b2c: 'Zebra', edu: 'Apfel' }, [
      category.id,
    ]);
    const banana = await newProduct({ b2c: 'Banane' }, [category.id]);
    await newProduct({ b2c: 'Elsewhere' });

    const first = await categoryProducts.list(shopId, category.id, {
      offset: 0,
      limit: 1,
    });
    expect(first).toMatchObject({
      items: [
        { id: zebra.id, name: 'Apfel', active: true, thumbnailUrl: null },
      ],
      total: 2,
      nextOffset: 1,
    });
    const second = await categoryProducts.list(shopId, category.id, {
      offset: 1,
      limit: 1,
    });
    expect(second.items.map((item) => item.name)).toEqual(['Banane']);
    expect(second.nextOffset).toBeNull();
    expect(banana.categoryIds).toEqual([category.id]);
  });

  it('adds and removes products from the category side', async () => {
    const shopId = await newShop();
    const category = await service.create(shopId, input('Side'));
    const product = await newProduct({ b2c: 'Added' });

    await categoryProducts.add(shopId, category.id, product.id);
    await categoryProducts.add(shopId, category.id, product.id); // again: fine
    expect((await productsService.get(product.id)).categoryIds).toEqual([
      category.id,
    ]);
    await categoryProducts.remove(shopId, category.id, product.id);
    await categoryProducts.remove(shopId, category.id, product.id); // again
    expect((await productsService.get(product.id)).categoryIds).toEqual([]);

    await expect(
      categoryProducts.add(
        shopId,
        category.id,
        '00000000-0000-4000-8000-000000000000',
      ),
    ).rejects.toThrow('Product not found');
    const otherShop = await newShop();
    await expect(
      categoryProducts.add(otherShop, category.id, product.id),
    ).rejects.toThrow('Category not found');
    await expect(
      categoryProducts.list(otherShop, category.id, { offset: 0, limit: 50 }),
    ).rejects.toThrow(NotFoundException);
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
