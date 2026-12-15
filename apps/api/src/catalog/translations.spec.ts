import { NotFoundException } from '@nestjs/common';
import type { ProductTranslation } from '@ecomshop/shared';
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
import { TranslationsService } from './translations.service.js';

// Needs a real PostgreSQL: runs when DATABASE_URL is set (see
// catalog.spec.ts). Writes its own rows and removes them afterwards.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

const none = { b2c: '', b2b: '', edu: '' };
const empty: ProductTranslation = {
  name: none,
  shortDescription: none,
  longDescription: none,
};

describe.skipIf(!url)('translations (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let service: TranslationsService;
  let shop: string;
  let otherShop: string;
  let product: string;
  let category: string;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    service = new TranslationsService(db);
    const shopRows = await db
      .insert(shops)
      .values([
        { name: `Tr ${run}`, type: 'b2c' },
        { name: `Tr other ${run}`, type: 'b2b' },
      ])
      .returning({ id: shops.id });
    [shop, otherShop] = shopRows.map((row) => row.id);
    [{ id: product }] = await db
      .insert(products)
      // From Kontor: its German texts are read-only, translations aren't.
      .values({ sku: `TR-${run}`, nameB2c: 'Würfel', inKontor: true })
      .returning({ id: products.id });
    [{ id: category }] = await db
      .insert(categories)
      .values({ shopId: shop, position: 0, name: 'Spiele', slug: `tr-${run}` })
      .returning({ id: categories.id });
  });

  afterAll(async () => {
    // Translations go with their product and category.
    if (product) await db.delete(products).where(eq(products.id, product));
    const shopIds = [shop, otherShop].filter(Boolean);
    if (shopIds.length) {
      await db.delete(categories).where(inArray(categories.shopId, shopIds));
      await db.delete(shops).where(inArray(shops.id, shopIds));
    }
    await pool.end();
  });

  it('answers every language, empty before anything is saved', async () => {
    expect(await service.ofProduct(product)).toEqual({
      fr: empty,
      it: empty,
      en: empty,
    });
    expect(await service.ofCategory(shop, category)).toEqual({
      fr: { name: '' },
      it: { name: '' },
      en: { name: '' },
    });
  });

  it('saves a product’s texts per language, cleaning the HTML', async () => {
    const french: ProductTranslation = {
      name: { b2c: 'Dé', b2b: '', edu: 'Dé pour écoles' },
      shortDescription: { ...none, b2c: 'Six faces' },
      longDescription: {
        ...none,
        b2c: '<p onclick="x()">Un <a href="https://example.ch">dé</a></p>',
      },
    };
    const saved = await service.saveForProduct(product, 'fr', french);
    expect(saved).toEqual({
      name: french.name,
      shortDescription: { ...none, b2c: '<p>Six faces</p>' },
      longDescription: {
        ...none,
        b2c: '<p>Un <a href="https://example.ch" rel="noopener nofollow">dé</a></p>',
      },
    });
    await service.saveForProduct(product, 'en', {
      ...empty,
      name: { ...none, b2c: 'Die' },
    });
    // Saving replaces the language's texts; the others stay.
    await service.saveForProduct(product, 'fr', {
      ...empty,
      name: { ...none, b2c: 'Dé à jouer' },
    });
    const all = await service.ofProduct(product);
    expect(all.fr).toEqual({ ...empty, name: { ...none, b2c: 'Dé à jouer' } });
    expect(all.en.name.b2c).toBe('Die');
    expect(all.it).toEqual(empty);
  });

  it('keeps no row for a language with nothing filled in', async () => {
    expect(
      await service.saveForProduct(product, 'en', {
        ...empty,
        longDescription: { ...none, b2c: '<p></p>' },
      }),
    ).toEqual(empty);
    const rows = await db
      .select({ locale: productTranslations.locale })
      .from(productTranslations)
      .where(eq(productTranslations.productId, product));
    expect(rows).toEqual([{ locale: 'fr' }]);
  });

  it('refuses an unknown product', async () => {
    await expect(service.ofProduct(UNKNOWN)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.saveForProduct(UNKNOWN, 'fr', empty),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('saves and clears a category’s name, only within its shop', async () => {
    expect(
      await service.saveForCategory(shop, category, 'fr', { name: 'Jeux' }),
    ).toEqual({ name: 'Jeux' });
    await service.saveForCategory(shop, category, 'fr', { name: 'Jeux 2' });
    await service.saveForCategory(shop, category, 'en', { name: 'Games' });
    expect(await service.ofCategory(shop, category)).toEqual({
      fr: { name: 'Jeux 2' },
      it: { name: '' },
      en: { name: 'Games' },
    });
    await service.saveForCategory(shop, category, 'en', { name: '' });
    expect((await service.ofCategory(shop, category)).en).toEqual({ name: '' });

    await expect(
      service.ofCategory(otherShop, category),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.saveForCategory(otherShop, category, 'fr', { name: 'Jeux' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes a category’s names with it', async () => {
    await db.delete(categories).where(eq(categories.id, category));
    expect(
      await db
        .select()
        .from(categoryTranslations)
        .where(eq(categoryTranslations.categoryId, category)),
    ).toEqual([]);
  });
});
