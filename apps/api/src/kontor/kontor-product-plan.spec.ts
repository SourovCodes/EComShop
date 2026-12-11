import { describe, expect, it } from 'vitest';
import type { ProductRow } from '../db/schema.js';
import type { KontorProduct } from './kontor.client.js';
import { hasColumns, planKontorProduct } from './kontor-product-plan.js';

const article = (over: Partial<KontorProduct> = {}): KontorProduct => ({
  sku: 'abel-AB12',
  title: 'Abel blocks',
  shortDescription: '<P>Kurz</P>',
  longDescription: 'Lang<BR>text',
  prices: { b2c: 7790, b2b: 4095, edu: 6232 },
  stock: 3,
  active: true,
  ean: '894',
  mpn: 'AB12',
  manufacturerKontorId: '104',
  minQuantity: null,
  quantityStep: null,
  categoryIds: ['ED36', 'gone'],
  images: ['a.jpg'],
  updatedAt: '2026-07-02T16:22:19.333',
  ...over,
});

const lookups = {
  manufacturers: new Map([['104', 'maker-1']]),
  categories: new Map([['ed36', ['cat-1', 'cat-2']]]),
};

describe('planKontorProduct', () => {
  it('merges the three types: B2B and Edu equal to B2C fall back to it', () => {
    const plan = planKontorProduct(
      {
        B2C: article(),
        B2B: article({ title: 'Abel blocks (pack)' }),
        EDU: article(),
      },
      lookups,
    );
    expect(plan.columns).toMatchObject({
      sku: 'abel-AB12',
      nameB2c: 'Abel blocks',
      nameB2b: 'Abel blocks (pack)',
      nameEdu: '',
      shortDescriptionB2c: '<p>Kurz</p>',
      shortDescriptionB2b: '',
      longDescriptionB2c: '<p>Lang<br />text</p>',
      priceB2c: 7790,
      manufacturerId: 'maker-1',
      inKontor: true,
      kontorUpdatedAt: '2026-07-02T16:22:19.333',
    });
    expect(plan.categoryIds).toEqual(['cat-1', 'cat-2']);
    expect(plan.unknownCategories).toEqual(['gone']);
    expect(plan.unknownManufacturer).toBeNull();
  });

  it('keeps the texts of a type Kontor didn’t send, from the product here', () => {
    const current = {
      nameB2b: 'Kept',
      shortDescriptionB2b: '',
      longDescriptionB2b: '',
      nameEdu: '',
      shortDescriptionEdu: '',
      longDescriptionEdu: '',
    } as ProductRow;
    const plan = planKontorProduct({ B2C: article() }, lookups, current);
    expect(plan.columns.nameB2b).toBe('Kept');
  });

  it('names a manufacturer it doesn’t know', () => {
    const plan = planKontorProduct(
      { B2C: article({ manufacturerKontorId: '999' }) },
      lookups,
    );
    expect(plan.columns.manufacturerId).toBeNull();
    expect(plan.unknownManufacturer).toBe('999');
  });

  it('tells whether a row already has the columns', () => {
    const { columns } = planKontorProduct({ B2C: article() }, lookups);
    const row = { ...columns, id: 'p1' } as unknown as ProductRow;
    expect(hasColumns(row, columns)).toBe(true);
    expect(hasColumns({ ...row, stock: 4 }, columns)).toBe(false);
  });
});
