import { PRODUCT_IMAGE_MAX } from '@ecomshop/shared';
import { cleanDescription } from '../catalog/description.js';
import type { ProductRow } from '../db/schema.js';
import type { KontorProduct, KontorShopType } from './kontor.client.js';

/** One article's rows from Kontor, by the shop type they were read for. */
export type KontorArticle = Partial<Record<KontorShopType, KontorProduct>>;

/** The product columns a Kontor article sets here. */
export type KontorProductColumns = Pick<
  ProductRow,
  | 'sku'
  | 'nameB2c'
  | 'nameB2b'
  | 'nameEdu'
  | 'shortDescriptionB2c'
  | 'shortDescriptionB2b'
  | 'shortDescriptionEdu'
  | 'longDescriptionB2c'
  | 'longDescriptionB2b'
  | 'longDescriptionEdu'
  | 'priceB2c'
  | 'priceB2b'
  | 'priceEdu'
  | 'stock'
  | 'active'
  | 'manufacturerId'
  | 'ean'
  | 'mpn'
  | 'minQuantity'
  | 'quantityStep'
  | 'inKontor'
  | 'kontorUpdatedAt'
  | 'kontorImages'
>;

export type PlannedProduct = {
  columns: KontorProductColumns;
  /** Our categories for its Kontor categories (every shop that has one). */
  categoryIds: string[];
  /** Image file names in Kontor, main one first. */
  images: string[];
  /** Its Kontor manufacturer id when it isn't here. */
  unknownManufacturer: string | null;
  /** Its Kontor category ids that no category here has. */
  unknownCategories: string[];
};

const TYPES = [
  ['B2C', 'B2c'],
  ['B2B', 'B2b'],
  ['EDU', 'Edu'],
] as const;

/**
 * What a Kontor article makes of its product here. The B2C row gives the
 * shared fields (prices, stock, codes…), else B2B's, else Edu's. Each
 * type's texts come from its own row; B2B or Edu texts equal to B2C's are
 * stored empty, so they show B2C's (as the admin does). A type Kontor
 * didn't send keeps `current`'s texts (a changes-only sync may miss one);
 * without `current`, it's empty. Descriptions are cleaned as on save.
 */
export function planKontorProduct(
  article: KontorArticle,
  lookups: {
    /** Our manufacturer id by its Kontor id. */
    manufacturers: Map<string, string>;
    /** Our category ids by Kontor category id, lower case. */
    categories: Map<string, string[]>;
  },
  current?: ProductRow,
): PlannedProduct {
  const base = article.B2C ?? article.B2B ?? article.EDU;
  if (!base) throw new Error('An article needs at least one row');

  const texts = {} as Pick<
    KontorProductColumns,
    | 'nameB2c'
    | 'nameB2b'
    | 'nameEdu'
    | 'shortDescriptionB2c'
    | 'shortDescriptionB2b'
    | 'shortDescriptionEdu'
    | 'longDescriptionB2c'
    | 'longDescriptionB2b'
    | 'longDescriptionEdu'
  >;
  const b2c = article.B2C && textsOf(article.B2C);
  for (const [type, suffix] of TYPES) {
    const row = article[type];
    const own = row ? textsOf(row) : undefined;
    for (const field of [
      'name',
      'shortDescription',
      'longDescription',
    ] as const) {
      const key = `${field}${suffix}` as const;
      if (!own) {
        texts[key] = current ? current[key] : '';
      } else if (type !== 'B2C' && b2c && own[field] === b2c[field]) {
        texts[key] = '';
      } else {
        texts[key] = own[field];
      }
    }
  }

  const manufacturerId = base.manufacturerKontorId
    ? (lookups.manufacturers.get(base.manufacturerKontorId) ?? null)
    : null;
  const categoryIds = new Set<string>();
  const unknownCategories: string[] = [];
  for (const kontorId of base.categoryIds) {
    const ours = lookups.categories.get(kontorId.toLowerCase());
    if (ours) for (const id of ours) categoryIds.add(id);
    else unknownCategories.push(kontorId);
  }

  return {
    columns: {
      sku: base.sku,
      ...texts,
      priceB2c: base.prices.b2c,
      priceB2b: base.prices.b2b,
      priceEdu: base.prices.edu,
      stock: base.stock,
      active: base.active,
      manufacturerId,
      ean: base.ean,
      mpn: base.mpn,
      minQuantity: base.minQuantity,
      quantityStep: base.quantityStep,
      inKontor: true,
      kontorUpdatedAt: base.updatedAt,
      // Each file once, as many as a product may have.
      kontorImages: [...new Set(base.images)].slice(0, PRODUCT_IMAGE_MAX),
    },
    categoryIds: [...categoryIds].toSorted(),
    images: base.images,
    unknownManufacturer:
      base.manufacturerKontorId && !manufacturerId
        ? base.manufacturerKontorId
        : null,
    unknownCategories,
  };
}

function textsOf(row: KontorProduct) {
  return {
    name: row.title.slice(0, 200),
    shortDescription: cleanDescription(row.shortDescription),
    longDescription: cleanDescription(row.longDescription),
  };
}

/** Whether `row` already has every column Kontor would set. */
export function hasColumns(
  row: ProductRow,
  columns: KontorProductColumns,
): boolean {
  return (Object.keys(columns) as (keyof KontorProductColumns)[]).every(
    (key) => {
      const here = row[key];
      const there = columns[key];
      return Array.isArray(there)
        ? Array.isArray(here) && sameList(here, there)
        : here === there;
    },
  );
}

function sameList(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}
