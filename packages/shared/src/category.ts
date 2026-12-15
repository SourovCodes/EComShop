import { z } from 'zod';
import type { TranslationLocale } from './constants.js';

export const CATEGORY_NAME_MAX = 100;
/** The most categories one shop can have (its whole tree is saved at once). */
export const CATEGORY_MAX = 5000;
export const CATEGORY_SLUG_MAX = 100;

/** Lower-case letters and digits in groups joined by single dashes. */
export const CATEGORY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Letters that need more than dropping an accent. */
const SPELLED: Record<string, string> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  å: 'a',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
};

/**
 * A URL slug made from a name: "Spiele & Bücher" → "spiele-buecher".
 * German umlauts become ae/oe/ue, letters like æ, œ, ø and ł are spelled
 * out, other accents are dropped (é → e), and anything else that isn't a
 * letter or digit separates words.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[äöüßæœøåłđðþ]/g, (char) => SPELLED[char] ?? char)
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CATEGORY_SLUG_MAX)
    .replace(/-+$/, '');
}

export const categorySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Required')
  .max(CATEGORY_SLUG_MAX)
  .regex(
    CATEGORY_SLUG_PATTERN,
    'Use lower-case letters, digits and single dashes, e.g. geometrie-sets',
  );

/** What an admin fills in to create or edit a category. */
export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(CATEGORY_NAME_MAX),
  /** Unique among the categories under the same parent. */
  slug: categorySlugSchema,
  /** Null for a top-level category. Must belong to the same shop. */
  parentId: z.uuid().nullable(),
  /** Inactive categories (and what's under them) are hidden from the shop. */
  active: z.boolean(),
});
export type CategoryInput = z.input<typeof categoryInputSchema>;
export type CategoryInputData = z.output<typeof categoryInputSchema>;

/**
 * A category's name in one other language (PUT
 * /shops/:shopId/categories/:id/translations/:locale). Empty for none: the
 * shop then shows the German name. The slug is the same in every language.
 */
export const categoryTranslationInputSchema = z.object({
  name: z.string().trim().max(CATEGORY_NAME_MAX),
});
export type CategoryTranslationInput = z.input<
  typeof categoryTranslationInputSchema
>;
export type CategoryTranslation = z.output<
  typeof categoryTranslationInputSchema
>;

/** A category's name in every other language; empty where none is saved. */
export type CategoryTranslations = Record<
  TranslationLocale,
  CategoryTranslation
>;

/** A category as returned by the API. */
/**
 * A category's picture, any shape: the original as uploaded plus a WebP
 * thumbnail, made and checked like product images. Its alt text is the
 * category's name.
 */
export const categoryImageSchema = z.object({
  url: z.url(),
  thumbnailUrl: z.url(),
  /** In pixels, as shown. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type CategoryImage = z.infer<typeof categoryImageSchema>;

export const categorySchema = categoryInputSchema.extend({
  id: z.uuid(),
  shopId: z.uuid(),
  /** Its place among its siblings, from 0. */
  position: z.number().int().min(0),
  /** Categories directly under it. */
  childCount: z.number().int().min(0),
  /** Products placed directly in it. */
  productCount: z.number().int().min(0),
  /** Set with PUT …/:id/image, not with the other fields. */
  image: categoryImageSchema.nullable(),
  /** Its id in Kontor (the CRM) if it came from there; set by the sync. */
  kontorCategoryId: z.string().nullable(),
});
export type Category = z.infer<typeof categorySchema>;

/** A product in a category's list (GET …/:id/products). */
export type CategoryProduct = {
  id: string;
  sku: string;
  /** The title this category's shop shows (its type's, else the first filled). */
  name: string;
  active: boolean;
  thumbnailUrl: string | null;
};

/** A page of a category's products, by title. */
export type CategoryProductPage = {
  items: CategoryProduct[];
  total: number;
  /** Where the next page starts; null after the last one. */
  nextOffset: number | null;
};

/** ?offset=&limit= for a category's products: 50 a page, at most 100. */
export const categoryProductsQuerySchema = z.object({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type CategoryProductsQuery = z.output<
  typeof categoryProductsQuerySchema
>;

/**
 * A whole new arrangement of a shop's tree (PUT …/categories/tree): every
 * category once, each parent before what is under it, as the tree shows
 * them; siblings take their places in this order.
 */
export const categoryTreeSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.uuid().transform((id) => id.toLowerCase()),
        parentId: z
          .uuid()
          .transform((id) => id.toLowerCase())
          .nullable(),
      }),
    )
    .max(CATEGORY_MAX),
});
export type CategoryTreeInput = z.output<typeof categoryTreeSchema>;

/** A new order for the categories under one parent (null: the top level). */
export const categoryOrderSchema = z.object({
  parentId: z.uuid().nullable(),
  ids: z.array(z.uuid()).max(1000),
});
export type CategoryOrderInput = z.infer<typeof categoryOrderSchema>;
