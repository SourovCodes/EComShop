import { NotFoundException } from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import {
  storefrontProductsQuerySchema,
  type ProductInputData,
  type ShopType,
} from '@ecomshop/shared';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { CategoriesService } from '../catalog/categories.service.js';
import { ProductsService } from '../catalog/products.service.js';
import { ShopsService } from '../catalog/shops.service.js';
import {
  categories,
  manufacturers,
  productCategories,
  productImages,
  products,
  shops,
} from '../db/schema.js';
import { StorefrontService } from './storefront.service.js';

// Needs a real PostgreSQL, like catalog.spec.ts.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });

describe.skipIf(!url)('storefront (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let storefront: StorefrontService;
  let shopsService: ShopsService;
  let categoriesService: CategoriesService;
  let productsService: ProductsService;
  const shopIds: string[] = [];
  const productIds: string[] = [];
  let shopCount = 0;
  let productCount = 0;

  const newShop = async (type: ShopType = 'b2c', domain?: string | null) => {
    const n = ++shopCount;
    const shop = await shopsService.create({
      key: `sf-${run}-${n}`,
      name: `Storefront test ${n}`,
      type,
      domain: domain === undefined ? `sf-${n}-${run}.example.ch` : domain,
      kontorShopId: null,
      paymentMethods: ['invoice'],
      email: null,
      shippingFee: 900,
      freeShippingFrom: 10000,
    });
    shopIds.push(shop.id);
    return shop;
  };
  const newCategory = async (
    shopId: string,
    name: string,
    parentId: string | null = null,
    active = true,
  ) =>
    categoriesService.create(shopId, {
      name,
      slug: name.toLowerCase(),
      parentId,
      active,
    });
  /** A product whose titles carry the run's tag, so searches find only ours. */
  const newProduct = async (
    title: string,
    fields: Partial<ProductInputData> = {},
  ) => {
    const product = await productsService.create({
      sku: `SF-${run}-${++productCount}`,
      name: { b2c: `${run} ${title}`, b2b: '', edu: '' },
      shortDescription: { b2c: '', b2b: '', edu: '' },
      longDescription: { b2c: '', b2b: '', edu: '' },
      prices: { b2c: 1000, b2b: 800, edu: 700 },
      stock: 5,
      active: true,
      categoryIds: [],
      manufacturerId: null,
      ean: '',
      mpn: '',
      minQuantity: null,
      quantityStep: null,
      ...fields,
    });
    productIds.push(product.id);
    return product;
  };
  const list = (shopId: string, query: object = {}) =>
    storefront.products(
      shopId,
      storefrontProductsQuerySchema.parse({ q: run, ...query }),
    );
  const titles = (page: { items: { name: string }[] }) =>
    page.items.map((item) => item.name.replace(`${run} `, ''));

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    storefront = new StorefrontService(db, disk);
    shopsService = new ShopsService(db);
    categoriesService = new CategoriesService(db, disk);
    productsService = new ProductsService(db, disk);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productCategories)
        .where(inArray(productCategories.productId, productIds));
      await db
        .delete(productImages)
        .where(inArray(productImages.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    if (shopIds.length) {
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('answers a shop by its id or short name, with or without a domain', async () => {
    const shop = await newShop('b2c');
    const expected = {
      id: shop.id,
      key: shop.key,
      name: shop.name,
      type: 'b2c',
      pricesShown: true,
      pricesIncludeVat: true,
      shippingFee: 900,
      freeShippingFrom: 10000,
    };
    expect(await storefront.shop(shop.id)).toEqual(expected);
    expect(await storefront.shopByKey(`SF-${run}-1`)).toEqual(expected);
    await expect(storefront.shopByKey(`nobody-${run}`)).rejects.toThrow(
      NotFoundException,
    );
    const b2b = await newShop('b2b', null);
    expect(await storefront.shop(b2b.id)).toMatchObject({
      type: 'b2b',
      pricesShown: false,
      pricesIncludeVat: false,
    });
    const edu = await newShop('edu');
    expect(await storefront.shop(edu.id)).toMatchObject({
      type: 'edu',
      pricesShown: true,
      pricesIncludeVat: true,
    });
    await expect(
      storefront.shop('00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(NotFoundException);
  });

  it('lists the active tree, parents first, without hidden branches', async () => {
    const shop = await newShop();
    const other = await newShop();
    const maths = await newCategory(shop.id, 'Mathe');
    const games = await newCategory(shop.id, 'Spiele');
    const geo = await newCategory(shop.id, 'Geometrie', maths.id);
    const hidden = await newCategory(shop.id, 'Versteckt', null, false);
    await newCategory(shop.id, 'Darunter', hidden.id);
    await newCategory(shop.id, 'Aus', maths.id, false);
    await newCategory(other.id, 'Fremd');

    expect(await storefront.categories(shop.id)).toEqual([
      {
        id: maths.id,
        parentId: null,
        name: 'Mathe',
        slug: 'mathe',
        image: null,
      },
      {
        id: geo.id,
        parentId: maths.id,
        name: 'Geometrie',
        slug: 'geometrie',
        image: null,
      },
      {
        id: games.id,
        parentId: null,
        name: 'Spiele',
        slug: 'spiele',
        image: null,
      },
    ]);
  });

  it('lists only active products, with the price of a b2c shop', async () => {
    const shop = await newShop('b2c');
    await newProduct('Aktiv');
    await newProduct('Inaktiv', { active: false });
    await newProduct('Leer', { stock: 0 });
    await newProduct('Ohne Preis', {
      prices: { b2c: null, b2b: 800, edu: 700 },
    });

    const page = await list(shop.id);
    expect(page.total).toBe(3);
    // Only what is in stock: "Leer" drops out.
    expect((await list(shop.id, { inStock: 'true' })).total).toBe(2);
    expect(
      page.items.map(({ name, price, inStock }) => ({
        name: name.replace(`${run} `, ''),
        price,
        inStock,
      })),
    ).toEqual([
      { name: 'Aktiv', price: 1000, inStock: true },
      { name: 'Leer', price: 1000, inStock: false },
      { name: 'Ohne Preis', price: null, inStock: true },
    ]);
    // Nothing but what a visitor may see.
    expect(Object.keys(page.items[0]).toSorted()).toEqual([
      'id',
      'inStock',
      'manufacturerId',
      'manufacturerName',
      'name',
      'price',
      'sku',
      'thumbnailUrl',
    ]);

    expect(titles(await list(shop.id, { sort: 'price-desc' }))).toEqual([
      'Aktiv',
      'Leer',
      'Ohne Preis',
    ]);
    // Newest: the one added last first.
    expect(titles(await list(shop.id, { sort: 'newest' }))).toEqual([
      'Ohne Preis',
      'Leer',
      'Aktiv',
    ]);
  });

  it('shows no prices in b2b shops, the edu price in edu shops, and their own titles', async () => {
    const b2b = await newShop('b2b');
    const edu = await newShop('edu');
    const tag = `${run}x`;
    const cheap = await newProduct('unused', {
      name: { b2c: `${tag} Zirkel`, b2b: `${tag} Zirkel Profi`, edu: '' },
      prices: { b2c: 100, b2b: 50, edu: 40 },
    });
    await newProduct('unused', {
      name: { b2c: `${tag} Abakus`, b2b: '', edu: `${tag} Abakus Schule` },
      prices: { b2c: 900, b2b: 850, edu: 800 },
    });

    // Asked by price, sorted by name: the order would give prices away.
    const hidden = await list(b2b.id, { q: tag, sort: 'price-asc' });
    expect(hidden.items.map((item) => item.name)).toEqual([
      `${tag} Abakus`,
      `${tag} Zirkel Profi`,
    ]);
    expect(hidden.items.map((item) => item.price)).toEqual([null, null]);
    const shown = await list(edu.id, { q: tag, sort: 'price-asc' });
    expect(shown.items.map((item) => [item.name, item.price])).toEqual([
      [`${tag} Zirkel`, 40],
      [`${tag} Abakus Schule`, 800],
    ]);
    expect((await storefront.product(b2b.id, cheap.sku)).price).toBeNull();
  });

  it('pages through a search', async () => {
    const shop = await newShop();
    const tag = `${run}p`;
    for (const title of ['Heft 10', 'Heft 2', 'Heft 1']) {
      await newProduct('unused', {
        name: { b2c: `${tag} ${title}`, b2b: '', edu: '' },
      });
    }
    const first = await list(shop.id, { q: tag, limit: 2 });
    expect(first.total).toBe(3);
    expect(first.items.map((item) => item.name)).toEqual([
      `${tag} Heft 1`,
      `${tag} Heft 2`,
    ]);
    expect(first.nextOffset).toBe(2);
    const second = await list(shop.id, { q: tag, limit: 2, offset: 2 });
    expect(second.items.map((item) => item.name)).toEqual([`${tag} Heft 10`]);
    expect(second.nextOffset).toBeNull();
    // % is plain text.
    expect((await list(shop.id, { q: `${tag}%` })).total).toBe(0);
  });

  it("lists a category's products with those under it", async () => {
    const shop = await newShop();
    const other = await newShop();
    const maths = await newCategory(shop.id, 'Mathe');
    const geo = await newCategory(shop.id, 'Geometrie', maths.id);
    const off = await newCategory(shop.id, 'Aus', maths.id, false);
    const games = await newCategory(shop.id, 'Spiele');
    const foreign = await newCategory(other.id, 'Fremd');
    const both = await newProduct('Beides', {
      categoryIds: [maths.id, geo.id, foreign.id],
    });
    await newProduct('Tief', { categoryIds: [geo.id] });
    await newProduct('Versteckt', { categoryIds: [off.id] });
    await newProduct('Spiel', { categoryIds: [games.id] });

    const inMaths = await list(shop.id, { category: maths.id });
    expect(titles(inMaths)).toEqual(['Beides', 'Tief']);
    expect(inMaths.total).toBe(2);
    expect(titles(await list(shop.id, { category: geo.id }))).toEqual([
      'Beides',
      'Tief',
    ]);

    // A hidden category, or another shop's, isn't there at all.
    for (const category of [off.id, foreign.id]) {
      await expect(list(shop.id, { category })).rejects.toThrow(
        NotFoundException,
      );
    }

    // Its categories: this shop's visible ones only.
    const product = await storefront.product(shop.id, both.sku);
    expect(product.categoryIds).toEqual([maths.id, geo.id].toSorted());
  });

  it('shows one product by its SKU, whatever the case', async () => {
    const shop = await newShop('b2c');
    const made = await newProduct('Einzel', {
      shortDescription: { b2c: '<p>Kurz</p>', b2b: '', edu: '' },
      longDescription: { b2c: '<p>Lang</p>', b2b: '<p>Profi</p>', edu: '' },
      ean: '7612345678900',
      mpn: 'MPN-1',
      minQuantity: 2,
      quantityStep: 2,
    });
    await db.insert(productImages).values(
      [1, 0].map((position) => ({
        productId: made.id,
        position,
        key: `products/${made.id}/${position}.jpg`,
        thumbnailKey: `products/${made.id}/${position}-thumb.webp`,
        contentType: 'image/jpeg',
        width: 800,
        height: 600,
        size: 1000,
        alt: position === 0 ? 'Vorne' : '',
      })),
    );

    expect(await storefront.product(shop.id, made.sku.toLowerCase())).toEqual({
      id: made.id,
      sku: made.sku,
      name: `${run} Einzel`,
      price: 1000,
      inStock: true,
      thumbnailUrl: `https://media.test/products/${made.id}/0-thumb.webp`,
      manufacturerId: null,
      manufacturerName: null,
      shortDescription: '<p>Kurz</p>',
      longDescription: '<p>Lang</p>',
      images: [
        {
          url: `https://media.test/products/${made.id}/0.jpg`,
          thumbnailUrl: `https://media.test/products/${made.id}/0-thumb.webp`,
          alt: 'Vorne',
          width: 800,
          height: 600,
        },
        {
          url: `https://media.test/products/${made.id}/1.jpg`,
          thumbnailUrl: `https://media.test/products/${made.id}/1-thumb.webp`,
          alt: '',
          width: 800,
          height: 600,
        },
      ],
      ean: '7612345678900',
      mpn: 'MPN-1',
      minQuantity: 2,
      quantityStep: 2,
      categoryIds: [],
    });
    // A b2b shop shows its own description.
    const b2b = await newShop('b2b');
    expect(await storefront.product(b2b.id, made.sku)).toMatchObject({
      shortDescription: '<p>Kurz</p>',
      longDescription: '<p>Profi</p>',
    });

    const inactive = await newProduct('Weg', { active: false });
    for (const sku of [inactive.sku, `nope-${run}`]) {
      await expect(storefront.product(shop.id, sku)).rejects.toThrow(
        NotFoundException,
      );
    }
  });

  it("lists one manufacturer's products, with its name", async () => {
    const shop = await newShop();
    const [maker] = await db
      .insert(manufacturers)
      .values({ kontorId: `sf-${run}-a`, name: `${run} Marke` })
      .returning();
    try {
      const tag = `${run}m`;
      const made = await newProduct(`${tag} Kreisel`, {
        manufacturerId: maker.id,
      });
      await newProduct(`${tag} Anderes`);

      const page = await list(shop.id, { q: tag, manufacturer: maker.id });
      expect(page.items).toMatchObject([
        {
          id: made.id,
          manufacturerId: maker.id,
          manufacturerName: `${run} Marke`,
        },
      ]);
    } finally {
      await db
        .update(products)
        .set({ manufacturerId: null })
        .where(eq(products.manufacturerId, maker.id));
      await db.delete(manufacturers).where(eq(manufacturers.id, maker.id));
    }
  });

  it('prices a cart: fitted quantities, problems, shipping and total', async () => {
    const shop = await newShop('b2c');
    const pens = await newProduct('Stifte', {
      minQuantity: 5,
      quantityStep: 5,
    });
    const empty = await newProduct('Leer', { stock: 0 });
    const unpriced = await newProduct('Gratis', {
      prices: { b2c: null, b2b: 1, edu: 1 },
    });
    const off = await newProduct('Weg', { active: false });

    const cart = await storefront.cart(shop.id, {
      items: [
        { sku: pens.sku.toLowerCase(), quantity: 2 },
        { sku: pens.sku, quantity: 4 },
        { sku: empty.sku, quantity: 1 },
        { sku: unpriced.sku, quantity: 1 },
        { sku: off.sku, quantity: 1 },
        { sku: 'nicht-da', quantity: 1 },
      ],
    });
    expect(
      cart.lines.map(({ product, quantity, total, problem }) => ({
        sku: product.sku,
        quantity,
        total,
        problem,
      })),
    ).toEqual([
      // 2 + 4 asked: the next step above the minimum of 5.
      { sku: pens.sku, quantity: 10, total: 10000, problem: null },
      { sku: empty.sku, quantity: 1, total: 1000, problem: 'outOfStock' },
      { sku: unpriced.sku, quantity: 1, total: null, problem: 'noPrice' },
    ]);
    expect(cart.removed).toEqual([off.sku, 'nicht-da']);
    // Only what can be ordered counts; from 100.00 shipping is free.
    expect(cart).toMatchObject({
      subtotal: 10000,
      shipping: 0,
      total: 10000,
      orderable: false,
    });

    const small = await storefront.cart(shop.id, {
      items: [{ sku: pens.sku, quantity: 5 }],
    });
    expect(small).toMatchObject({
      subtotal: 5000,
      shipping: 900,
      total: 5900,
      orderable: true,
    });
    expect(await storefront.cart(shop.id, { items: [] })).toMatchObject({
      lines: [],
      total: 0,
      orderable: false,
    });
  });
});
