import { NotFoundException } from '@nestjs/common';
import { InMemoryDisk } from '@nestjs/storage';
import {
  translationTodoQuerySchema,
  type TranslationTodoItem,
} from '@ecomshop/shared';
import { eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  categories,
  categoryTranslations,
  productTranslations,
  products,
  shops,
} from '../db/schema.js';
import { CategoriesService } from './categories.service.js';
import { CategoryTranslationsService } from './category-translations.service.js';
import { ProductTranslationsService } from './product-translations.service.js';
import { ProductsService } from './products.service.js';
import { ShopsService } from './shops.service.js';

// Needs a real PostgreSQL, like catalog.spec.ts.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
const empty = { b2c: '', b2b: '', edu: '' };

describe.skipIf(!url)('translations (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let productsService: ProductsService;
  let translations: ProductTranslationsService;
  let categoriesService: CategoriesService;
  let categoryTranslationsService: CategoryTranslationsService;
  let shopId: string;
  const productIds: string[] = [];
  let productCount = 0;

  const fields = (title: string, active = true) => ({
    sku: `TR-${run}-${++productCount}`,
    name: { ...empty, b2c: title },
    shortDescription: empty,
    longDescription: { ...empty, b2c: '<p>Lang</p>' },
    prices: { b2c: 1000, b2b: null, edu: null },
    stock: 1,
    active,
    categoryIds: [],
    manufacturerId: null,
    ean: '',
    mpn: '',
    minQuantity: null,
    quantityStep: null,
  });
  const newProduct = async (title: string, active = true) => {
    const product = await productsService.create(fields(title, active));
    productIds.push(product.id);
    return product;
  };
  /** Our products in the to-do list of a language, whatever else is there. */
  const todo = async (language: 'fr' | 'it' | 'en') => {
    const ours: TranslationTodoItem[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const page = await translations.todo(
        translationTodoQuerySchema.parse({ language, offset, limit: 100 }),
      );
      ours.push(...page.items.filter((item) => productIds.includes(item.id)));
      offset = page.nextOffset;
    }
    return ours;
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    productsService = new ProductsService(db, disk);
    translations = new ProductTranslationsService(db);
    categoriesService = new CategoriesService(db, disk);
    categoryTranslationsService = new CategoryTranslationsService(db);
    const shop = await new ShopsService(db).create({
      name: `Translations test ${run}`,
      type: 'b2c',
      domain: null,
      kontorShopId: null,
      paymentMethods: ['invoice'],
      headerVariant: 'wide',
      footerVariant: 'default',
    });
    shopId = shop.id;
  });

  afterAll(async () => {
    if (productIds.length) {
      await db
        .delete(productTranslations)
        .where(inArray(productTranslations.productId, productIds));
      await db.delete(products).where(inArray(products.id, productIds));
    }
    await db.delete(categories).where(eq(categories.shopId, shopId));
    await db.delete(shops).where(eq(shops.id, shopId));
    await pool.end();
  });

  it('saves, replaces and removes a product’s texts in a language', async () => {
    const product = await newProduct('Zirkel');
    const before = await translations.get(product.id);
    expect(before.source.name).toEqual({ ...empty, b2c: 'Zirkel' });
    expect(before.translations).toEqual({ fr: null, it: null, en: null });

    const saved = await translations.save(product.id, 'fr', {
      name: { ...empty, b2c: 'Compas' },
      shortDescription: empty,
      longDescription: {
        ...empty,
        b2c: '<p onclick="x()">Long <a href="https://example.ch">ici</a></p><script>x</script>',
      },
    });
    expect(saved).toMatchObject({
      name: { ...empty, b2c: 'Compas' },
      outdated: false,
    });
    // Cleaned like the product's own descriptions.
    expect(saved?.longDescription.b2c).toBe(
      '<p>Long <a href="https://example.ch" rel="noopener nofollow">ici</a></p>',
    );

    // Longer than the product form allows its own short description.
    const longShort = `<p>${'x'.repeat(2000)}</p>`;
    expect(
      (
        await translations.save(product.id, 'en', {
          name: empty,
          shortDescription: { ...empty, b2c: longShort },
          longDescription: empty,
        })
      )?.shortDescription.b2c,
    ).toBe(longShort);

    await translations.save(product.id, 'fr', {
      name: { ...empty, b2c: 'Compas à pointes' },
      shortDescription: empty,
      longDescription: empty,
    });
    const after = await translations.get(product.id);
    expect(after.translations.fr).toMatchObject({
      name: { ...empty, b2c: 'Compas à pointes' },
      longDescription: empty,
    });
    expect(after.translations.it).toBeNull();

    expect(
      await translations.save(product.id, 'fr', {
        name: empty,
        shortDescription: empty,
        longDescription: empty,
      }),
    ).toBeNull();
    expect((await translations.get(product.id)).translations.fr).toBeNull();

    await expect(
      translations.get('00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      translations.save('00000000-0000-4000-8000-000000000000', 'fr', {
        name: { ...empty, b2c: 'x' },
        shortDescription: empty,
        longDescription: empty,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('marks a translation outdated once the product’s texts change', async () => {
    const product = await newProduct('Lineal');
    const input = {
      name: { ...empty, b2c: 'Règle' },
      shortDescription: empty,
      longDescription: empty,
    };
    await translations.save(product.id, 'fr', input);
    const outdated = async () =>
      (await translations.get(product.id)).translations.fr?.outdated;
    expect(await outdated()).toBe(false);

    // Not a text: still current.
    const current = fields('Lineal');
    await productsService.update(product.id, {
      ...current,
      sku: product.sku,
      stock: 9,
    });
    expect(await outdated()).toBe(false);

    await productsService.update(product.id, {
      ...current,
      sku: product.sku,
      name: { ...empty, b2c: 'Lineal 30 cm' },
    });
    expect(await outdated()).toBe(true);

    // Saved again, even unchanged: checked against today's texts.
    await translations.save(product.id, 'fr', input);
    expect(await outdated()).toBe(false);
  });

  it('lists what is left to translate into a language', async () => {
    const missing = await newProduct('Heft');
    const done = await newProduct('Stift');
    const stale = await newProduct('Kreide');
    const inactive = await newProduct('Weg', false);
    const input = {
      name: { ...empty, b2c: 'x' },
      shortDescription: empty,
      longDescription: empty,
    };
    await translations.save(done.id, 'it', input);
    await translations.save(stale.id, 'it', input);
    await db
      .update(products)
      .set({ nameB2c: 'Kreide weiss' })
      .where(eq(products.id, stale.id));

    const left = await todo('it');
    const status = (id: string) => left.find((item) => item.id === id)?.status;
    expect(status(missing.id)).toBe('missing');
    expect(status(stale.id)).toBe('outdated');
    expect(status(done.id)).toBeUndefined();
    expect(status(inactive.id)).toBeUndefined();
    expect(left.find((item) => item.id === stale.id)).toMatchObject({
      sku: stale.sku,
      name: { ...empty, b2c: 'Kreide weiss' },
      longDescription: { ...empty, b2c: '<p>Lang</p>' },
    });
    // Another language has its own list.
    expect((await todo('en')).some((item) => item.id === done.id)).toBe(true);
  });

  it('saves categories’ names per language and marks renamed ones', async () => {
    const category = await categoriesService.create(shopId, {
      name: 'Spiele',
      slug: `spiele-${run}`,
      parentId: null,
      active: true,
    });
    const other = await categoriesService.create(shopId, {
      name: 'Mathe',
      slug: `mathe-${run}`,
      parentId: null,
      active: true,
    });
    expect(
      await categoryTranslationsService.save(shopId, category.id, {
        fr: 'Jeux',
        it: 'Giochi',
        en: '',
      }),
    ).toEqual({
      categoryId: category.id,
      name: 'Spiele',
      translations: { fr: 'Jeux', it: 'Giochi', en: '' },
      outdated: [],
    });

    // Replaces all of them: Italian is gone.
    await categoryTranslationsService.save(shopId, category.id, {
      fr: 'Jeux',
      it: '',
      en: 'Games',
    });
    await categoriesService.update(shopId, category.id, {
      name: 'Spiele & Spass',
      slug: `spiele-${run}`,
      parentId: null,
      active: true,
    });
    const listed = await categoryTranslationsService.list(shopId);
    expect(listed.find((c) => c.categoryId === category.id)).toEqual({
      categoryId: category.id,
      name: 'Spiele & Spass',
      translations: { fr: 'Jeux', it: '', en: 'Games' },
      outdated: expect.arrayContaining(['fr', 'en']),
    });
    expect(listed.find((c) => c.categoryId === other.id)).toEqual({
      categoryId: other.id,
      name: 'Mathe',
      translations: { fr: '', it: '', en: '' },
      outdated: [],
    });

    // Not this shop's category.
    await expect(
      categoryTranslationsService.save(
        '00000000-0000-4000-8000-000000000000',
        category.id,
        { fr: 'x', it: '', en: '' },
      ),
    ).rejects.toThrow(NotFoundException);

    // Gone with the category.
    await categoriesService.remove(shopId, category.id);
    expect(
      await db
        .select()
        .from(categoryTranslations)
        .where(eq(categoryTranslations.categoryId, category.id)),
    ).toEqual([]);
  });
});
