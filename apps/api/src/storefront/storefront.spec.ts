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
import { CategoryTranslationsService } from '../catalog/category-translations.service.js';
import { ProductTranslationsService } from '../catalog/product-translations.service.js';
import { ProductsService } from '../catalog/products.service.js';
import { ShopsService } from '../catalog/shops.service.js';
import {
  categories,
  manufacturers,
  productCategories,
  productImages,
  productTranslations,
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
  let productTranslationsService: ProductTranslationsService;
  let categoryTranslationsService: CategoryTranslationsService;
  const shopIds: string[] = [];
  const productIds: string[] = [];
  let shopCount = 0;
  let productCount = 0;

  const newShop = async (type: ShopType = 'b2c', domain?: string | null) => {
    const n = ++shopCount;
    const shop = await shopsService.create({
      name: `Storefront test ${n}`,
      type,
      domain: domain === undefined ? `sf-${n}-${run}.example.ch` : domain,
      kontorShopId: null,
      paymentMethods: ['invoice'],
      key: `test-${crypto.randomUUID()}`,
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
    productTranslationsService = new ProductTranslationsService(db);
    categoryTranslationsService = new CategoryTranslationsService(db);
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productCategories)
        .where(inArray(productCategories.productId, productIds));
      await db
        .delete(productImages)
        .where(inArray(productImages.productId, productIds));
      await db
        .delete(productTranslations)
        .where(inArray(productTranslations.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    if (shopIds.length) {
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('finds a shop by its id and by its key', async () => {
    const shop = await newShop('b2c');
    const expected = {
      id: shop.id,
      key: shop.key,
      name: shop.name,
      type: 'b2c',
      settings: {},
      pricesShown: true,
      pricesIncludeVat: true,
    };
    expect(await storefront.shop(shop.id)).toEqual(expected);
    expect(await storefront.shopByKey(shop.key)).toEqual(expected);
    await expect(storefront.shopByKey(`nobody-${run}`)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      storefront.shop('00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(NotFoundException);
  });

  it('serves a shop without a domain by its id', async () => {
    const shop = await newShop('edu', null);
    expect(await storefront.shop(shop.id)).toMatchObject({
      type: 'edu',
      pricesShown: true,
      pricesIncludeVat: true,
    });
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

    expect(await storefront.categories(shop.id, 'de')).toEqual([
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
    expect(
      (await storefront.product(b2b.id, cheap.sku, 'de')).price,
    ).toBeNull();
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
    const product = await storefront.product(shop.id, both.sku, 'de');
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

    const product = await storefront.product(
      shop.id,
      made.sku.toLowerCase(),
      'de',
    );
    expect(product).toEqual({
      id: made.id,
      sku: made.sku,
      name: `${run} Einzel`,
      price: 1000,
      inStock: true,
      thumbnailUrl: `https://media.test/products/${made.id}/0-thumb.webp`,
      manufacturerId: null,
      manufacturerName: null,
      manufacturerLogo: null,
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

    const inactive = await newProduct('Weg', { active: false });
    for (const sku of [inactive.sku, `nope-${run}`]) {
      await expect(storefront.product(shop.id, sku, 'de')).rejects.toThrow(
        NotFoundException,
      );
    }
  });

  it('names categories in the language asked for, where translated', async () => {
    const shop = await newShop();
    const games = await newCategory(shop.id, 'Spiele');
    const maths = await newCategory(shop.id, 'Mathe');
    await categoryTranslationsService.save(shop.id, games.id, {
      fr: 'Jeux',
      it: '',
      en: 'Games',
    });
    const names = async (language: 'de' | 'fr' | 'it' | 'en') =>
      (await storefront.categories(shop.id, language)).map((c) => c.name);
    expect(await names('de')).toEqual(['Spiele', 'Mathe']);
    expect(await names('fr')).toEqual(['Jeux', 'Mathe']);
    expect(await names('it')).toEqual(['Spiele', 'Mathe']);
    expect(await names('en')).toEqual(['Games', 'Mathe']);
    // The address stays the catalog's in every language.
    expect(
      (await storefront.categories(shop.id, 'fr')).map((c) => c.slug),
    ).toEqual([games.slug, maths.slug]);
  });

  it('shows products in the language asked for, text by text', async () => {
    const shop = await newShop('b2c');
    const edu = await newShop('edu');
    const empty = { b2c: '', b2b: '', edu: '' };
    const category = await newCategory(shop.id, 'Sprachen');
    const made = await newProduct('Zirkel', {
      categoryIds: [category.id],
      shortDescription: { ...empty, b2c: '<p>Kurz</p>' },
      longDescription: { b2c: '<p>Lang</p>', b2b: '', edu: '<p>Schule</p>' },
    });
    await newProduct('Lineal', { categoryIds: [category.id] });
    await productTranslationsService.save(made.id, 'fr', {
      name: { ...empty, b2c: `${run} Compas` },
      shortDescription: empty,
      longDescription: { ...empty, b2c: '<p>Long</p>' },
    });

    const fr = await storefront.product(shop.id, made.sku, 'fr');
    expect(fr.name).toBe(`${run} Compas`);
    // Not translated: as the catalog stores it.
    expect(fr.shortDescription).toBe('<p>Kurz</p>');
    expect(fr.longDescription).toBe('<p>Long</p>');
    for (const language of ['de', 'it'] as const) {
      expect(
        await storefront.product(shop.id, made.sku, language),
      ).toMatchObject({
        name: `${run} Zirkel`,
        longDescription: '<p>Lang</p>',
      });
    }
    // The edu shop shows its own description: the b2c translation is of
    // another text, so it isn't used. The title has one version: translated.
    expect(await storefront.product(edu.id, made.sku, 'fr')).toMatchObject({
      name: `${run} Compas`,
      longDescription: '<p>Schule</p>',
    });

    // Lists: translated titles, sorted as shown, found under both titles.
    const inCategory = { category: category.id };
    expect(titles(await list(shop.id, { ...inCategory, lang: 'fr' }))).toEqual([
      'Compas',
      'Lineal',
    ]);
    expect(titles(await list(shop.id, inCategory))).toEqual([
      'Lineal',
      'Zirkel',
    ]);
    for (const q of [`${run} compas`, `${run} zirkel`]) {
      const found = await list(shop.id, { ...inCategory, lang: 'fr', q });
      expect(found.total).toBe(1);
      expect(found.items[0].id).toBe(made.id);
    }
    expect(
      (await list(shop.id, { ...inCategory, q: `${run} compas` })).total,
    ).toBe(0);
  });

  it('lists the brands with active products, and a brand’s products', async () => {
    const shop = await newShop();
    const [maker, unused] = await db
      .insert(manufacturers)
      .values([
        { kontorId: `sf-${run}-a`, name: `${run} Marke` },
        { kontorId: `sf-${run}-b`, name: `${run} Ohne Produkte` },
      ])
      .returning();
    try {
      const tag = `${run}m`;
      const made = await newProduct(`${tag} Kreisel`, {
        manufacturerId: maker.id,
      });
      await newProduct(`${tag} Versteckt`, {
        manufacturerId: unused.id,
        active: false,
      });
      await newProduct(`${tag} Anderes`);

      const brands = await storefront.manufacturers(shop.id);
      expect(brands.find((brand) => brand.id === maker.id)).toEqual({
        id: maker.id,
        name: `${run} Marke`,
        logo: null,
        productCount: 1,
      });
      // Only an inactive product: not a brand of the shop.
      expect(brands.some((brand) => brand.id === unused.id)).toBe(false);

      const page = await list(shop.id, { q: tag, manufacturer: maker.id });
      expect(page.items).toMatchObject([
        { id: made.id, manufacturerId: maker.id },
      ]);
    } finally {
      await db
        .update(products)
        .set({ manufacturerId: null })
        .where(inArray(products.manufacturerId, [maker.id, unused.id]));
      await db.delete(manufacturers).where(eq(manufacturers.id, maker.id));
      await db.delete(manufacturers).where(eq(manufacturers.id, unused.id));
    }
  });
});
