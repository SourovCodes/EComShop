import { NotFoundException } from '@nestjs/common';
import {
  storefrontProductQuerySchema,
  type StorefrontProductSummary,
} from '@ecomshop/shared';
import { count, eq, inArray } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { InMemoryDisk } from '@nestjs/storage';
import { Pool } from 'pg';
import {
  productImages,
  productTranslations,
  products,
  shops,
} from '../db/schema.js';
import { StorefrontService } from './storefront.service.js';

// Needs a real PostgreSQL: runs when DATABASE_URL is set (see
// catalog.spec.ts). Writes its own rows and removes them afterwards.
const url = process.env.DATABASE_URL;
const run = Math.random().toString(36).slice(2, 8);

describe.skipIf(!url)('storefront (PostgreSQL)', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  let service: StorefrontService;
  const disk = new InMemoryDisk({ publicUrl: 'https://media.test' });
  let b2cShop: string;
  let eduShop: string;
  let active: string;
  let inactive: string;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle({ client: pool });
    service = new StorefrontService(db, disk);
    const shopRows = await db
      .insert(shops)
      .values([
        { name: `Toys ${run}`, type: 'b2c' },
        { name: `School ${run}`, type: 'edu' },
      ])
      .returning({ id: shops.id });
    [b2cShop, eduShop] = shopRows.map((row) => row.id);
    const productRows = await db
      .insert(products)
      .values([
        {
          sku: `SF-A-${run}`,
          nameB2c: '0 Teddy',
          nameEdu: 'Teddy for schools',
          shortDescriptionB2c: '<p>Soft</p>',
          priceB2c: 2990,
          priceEdu: null,
          stock: 3,
          active: true,
        },
        { sku: `SF-B-${run}`, nameB2c: 'Hidden', stock: 1, active: false },
      ])
      .returning({ id: products.id });
    [active, inactive] = productRows.map((row) => row.id);
    await db.insert(productImages).values(
      [1, 0].map((position) => ({
        productId: active,
        position,
        key: `products/${active}/${position}.jpg`,
        thumbnailKey: `products/${active}/${position}-thumb.webp`,
        contentType: 'image/jpeg',
        width: 800,
        height: 600,
        size: 1000,
        alt: `Image ${position}`,
      })),
    );
  });

  afterAll(async () => {
    const ids = [active, inactive].filter(Boolean);
    if (ids.length) {
      await db
        .delete(productImages)
        .where(inArray(productImages.productId, ids));
      await db.delete(products).where(inArray(products.id, ids));
    }
    await db
      .delete(shops)
      .where(inArray(shops.id, [b2cShop, eduShop].filter(Boolean)));
    await pool.end();
  });

  it('shows the shop with whether its prices include VAT', async () => {
    expect(await service.shop(b2cShop)).toEqual({
      id: b2cShop,
      name: `Toys ${run}`,
      type: 'b2c',
      pricesIncludeVat: true,
    });
    expect((await service.shop(eduShop)).pricesIncludeVat).toBe(false);
  });

  it('refuses an unknown shop', async () => {
    await expect(
      service.shop('00000000-0000-4000-8000-000000000000'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('shows an active product in the shop type’s version', async () => {
    expect(await service.product(b2cShop, active)).toEqual({
      id: active,
      sku: `SF-A-${run}`,
      name: '0 Teddy',
      shortDescription: '<p>Soft</p>',
      longDescription: '',
      price: 2990,
      inStock: true,
      manufacturerName: null,
      images: [0, 1].map((position) => ({
        url: `https://media.test/products/${active}/${position}.jpg`,
        thumbnailUrl: `https://media.test/products/${active}/${position}-thumb.webp`,
        width: 800,
        height: 600,
        alt: `Image ${position}`,
      })),
    });
    const edu = await service.product(eduShop, active);
    expect(edu).toMatchObject({
      name: 'Teddy for schools',
      // An empty version shows B2C's.
      shortDescription: '<p>Soft</p>',
      price: null,
    });
  });

  it('hides an inactive product', async () => {
    await expect(service.product(b2cShop, inactive)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists only active products, a page at a time', async () => {
    const [{ total }] = await db
      .select({ total: count() })
      .from(products)
      .where(eq(products.active, true));
    const page = await service.products(
      b2cShop,
      storefrontProductQuerySchema.parse({ limit: 100 }),
    );
    expect(page.total).toBe(total);
    expect(page.items.length).toBe(Math.min(100, total));
    expect(page.nextOffset).toBe(total > 100 ? 100 : null);
    expect(page.items.some((item) => item.id === inactive)).toBe(false);
    // Page through every active product (the test's own may sort anywhere
    // in a large database): its main image (position 0) is the thumbnail,
    // and the inactive one never shows.
    const seen: StorefrontProductSummary[] = [];
    for (let offset: number | null = 0; offset !== null;) {
      const next = await service.products(
        b2cShop,
        storefrontProductQuerySchema.parse({ offset, limit: 100 }),
      );
      seen.push(...next.items);
      offset = next.nextOffset;
    }
    expect(seen.length).toBe(total);
    expect(seen.some((item) => item.id === inactive)).toBe(false);
    expect(seen.find((item) => item.id === active)).toEqual({
      id: active,
      sku: `SF-A-${run}`,
      name: '0 Teddy',
      price: 2990,
      inStock: true,
      thumbnailUrl: `https://media.test/products/${active}/0-thumb.webp`,
    });
  });

  it('shows texts in the language asked for, German where not translated', async () => {
    await db.insert(productTranslations).values({
      productId: active,
      locale: 'fr',
      nameB2c: '0 Nounours',
      longDescriptionB2c: '<p>Doux</p>',
    });
    expect(await service.product(b2cShop, active, 'fr')).toMatchObject({
      name: '0 Nounours',
      // Not translated: the German one.
      shortDescription: '<p>Soft</p>',
      longDescription: '<p>Doux</p>',
    });
    // A French title of another shop type comes before the German one.
    expect((await service.product(eduShop, active, 'fr')).name).toBe(
      '0 Nounours',
    );
    // No Italian at all, and German itself.
    expect((await service.product(b2cShop, active, 'it')).name).toBe('0 Teddy');
    expect((await service.product(b2cShop, active, 'de')).name).toBe('0 Teddy');

    const listed = async (shopId: string, lang: string) => {
      for (let offset: number | null = 0; offset !== null;) {
        const page = await service.products(
          shopId,
          storefrontProductQuerySchema.parse({ lang, offset, limit: 100 }),
        );
        const item = page.items.find((item) => item.id === active);
        if (item) return item.name;
        offset = page.nextOffset;
      }
      return undefined;
    };
    expect(await listed(b2cShop, 'fr')).toBe('0 Nounours');
    expect(await listed(eduShop, 'fr')).toBe('0 Nounours');
    expect(await listed(b2cShop, 'en')).toBe('0 Teddy');
    expect(await listed(eduShop, 'de')).toBe('Teddy for schools');
  });
});
