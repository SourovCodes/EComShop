import { z } from 'zod';
import {
  TRANSLATION_LOCALES,
  type ShopType,
  type TranslationLocale,
} from './constants.js';
import { rappenSchema } from './money.js';

/**
 * One price per shop type; a shop sells at the price for its type. null
 * means no price is set: shops of that type show the product, but it can't
 * be bought.
 */
export const productPricesSchema = z.object({
  /** Including VAT. */
  b2c: rappenSchema.nullable(),
  /** Excluding VAT. */
  b2b: rappenSchema.nullable(),
  /** Excluding VAT. */
  edu: rappenSchema.nullable(),
});
export type ProductPrices = z.infer<typeof productPricesSchema>;

/** The most characters the long description's HTML may have, when stored. */
export const LONG_DESCRIPTION_MAX_LENGTH = 50_000;
/** The most characters of text the short description may show. */
export const SHORT_DESCRIPTION_MAX_TEXT = 1000;
/** The most characters the short description's HTML may have, when stored. */
export const SHORT_DESCRIPTION_MAX_LENGTH = 5000;

const nameSchema = z.string().trim().max(200);
const shortDescriptionSchema = z
  .string()
  .trim()
  .max(SHORT_DESCRIPTION_MAX_LENGTH, 'The text is too long')
  .refine(
    (html) => htmlTextLength(html) <= SHORT_DESCRIPTION_MAX_TEXT,
    `Up to ${SHORT_DESCRIPTION_MAX_TEXT} characters`,
  );
const longDescriptionSchema = z
  .string()
  .trim()
  .max(LONG_DESCRIPTION_MAX_LENGTH, 'The text is too long');

/**
 * A text in three versions, one per shop type (like the prices). Any of
 * them may be empty: an empty one shows another (see productText).
 */
function perShopType<T extends z.ZodType>(version: T) {
  return z.object({ b2c: version, b2b: version, edu: version });
}

/** The most characters of an EAN or MPN. */
export const PRODUCT_CODE_MAX = 64;

const quantitySchema = z
  .number({ error: 'Enter a whole number' })
  .int('Must be a whole number')
  .min(1, 'At least 1')
  .max(1_000_000)
  .nullable()
  .default(null);

/** The most categories one product can be in, over all shops. */
export const PRODUCT_CATEGORIES_MAX = 200;

/**
 * What an admin fills in to create or edit a product. Every field is
 * required, also the empty or false ones: saving replaces the whole product,
 * so a client that leaves a field out (e.g. an older admin) is refused
 * instead of wiping it.
 */
export const productInputSchema = z.object({
  // Kept as typed (Kontor's article numbers mix cases); unique whatever
  // the case.
  sku: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(64)
    .regex(
      /^[A-Za-z0-9_-]*$/,
      'Use letters, digits, dashes and underscores, e.g. NB-A5_DOT',
    )
    // Not only dashes and underscores ('' is already "Required").
    .regex(/^$|[A-Za-z0-9]/, 'Needs at least one letter or digit'),
  /**
   * One version per shop type, at least one of them filled in; an empty
   * one shows another (see productText).
   */
  name: perShopType(nameSchema).refine(
    (name) => Boolean(name.b2c || name.b2b || name.edu),
    { path: ['b2c'], message: 'Enter a title for at least one shop type' },
  ),
  /**
   * Rich text as HTML, from the admin's editor, for product lists and
   * previews: up to SHORT_DESCRIPTION_MAX_TEXT characters of text. The API
   * cleans it on save like the long description.
   */
  shortDescription: perShopType(shortDescriptionSchema),
  /**
   * Rich text as HTML, from the admin's editor. The API cleans it on save
   * (only the tags in DESCRIPTION_TAGS stay), so show it as returned.
   */
  longDescription: perShopType(longDescriptionSchema),
  prices: productPricesSchema,
  /** Shared by all shops. */
  stock: z
    .number({ error: 'Enter a whole number' })
    .int('Must be a whole number')
    .nonnegative('Can’t be negative'),
  /** Sold in every shop when true; the admin starts new products inactive. */
  active: z.boolean(),
  /**
   * The categories it is in, from any shops' trees (each shop places it in
   * its own), each once. Saving replaces the whole list.
   */
  categoryIds: z
    // Lower case, so one id written two ways counts as one.
    .array(z.uuid().transform((id) => id.toLowerCase()))
    .max(PRODUCT_CATEGORIES_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Each category once'),
  /** Its manufacturer (from Kontor); null or left out for none. */
  manufacturerId: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .nullable()
    .default(null),
  /** EAN barcode; '' (or left out) for none. Not unique. */
  ean: z.string().trim().max(PRODUCT_CODE_MAX).default(''),
  /** Manufacturer part number; '' (or left out) for none. */
  mpn: z.string().trim().max(PRODUCT_CODE_MAX).default(''),
  /** The fewest that can be ordered; null (or left out) for any. */
  minQuantity: quantitySchema,
  /** Orders go up in steps of this; null (or left out) for any. */
  quantityStep: quantitySchema,
});
export type ProductInput = z.input<typeof productInputSchema>;

/**
 * A product from Kontor's links to categories made here (PUT
 * /products/:id/local-categories); Kontor sets the rest.
 */
export const productLocalCategoriesSchema = z.object({
  categoryIds: productInputSchema.shape.categoryIds,
});
/** A product input after validation (trimmed). */
export type ProductInputData = z.output<typeof productInputSchema>;

/**
 * A product as stored and returned by the API. Stock may drop below zero
 * when two shops sell the last item at the same time.
 */
export const productSchema = productInputSchema.extend({
  id: z.string().min(1),
  stock: z.number().int(),
  /**
   * null for a product made here. For one from Kontor (read-only here):
   * whether Kontor still has it.
   */
  inKontor: z.boolean().nullable(),
  /** Kontor's last change to it (its Updatedatum, as sent); null if none. */
  kontorUpdatedAt: z.string().nullable(),
});
export type Product = z.infer<typeof productSchema>;

/** The title and descriptions a shop of this type shows. */
export type ProductText = {
  name: string;
  shortDescription: string;
  longDescription: string;
};

/**
 * The texts for one shop type: each field that is empty for that type
 * shows the first filled version, in the order B2C, B2B, Edu.
 */
export function productText(
  product: Pick<Product, 'name' | 'shortDescription' | 'longDescription'>,
  type: ShopType,
): ProductText {
  const pick = (versions: Record<ShopType, string>) =>
    versions[type] || versions.b2c || versions.b2b || versions.edu;
  return {
    name: pick(product.name),
    shortDescription: pick(product.shortDescription),
    longDescription: pick(product.longDescription),
  };
}

/** A language the texts can be translated into: fr, it or en. */
export const translationLocaleSchema = z.enum(TRANSLATION_LOCALES);

/**
 * A product's texts in one other language (PUT
 * /products/:id/translations/:locale), in the same three versions as the
 * German ones. Any may be empty: the shop then shows another version in
 * that language, or else the German text (see translatedProductText).
 * Saving replaces all of them for that language.
 */
export const productTranslationInputSchema = z.object({
  name: perShopType(nameSchema),
  shortDescription: perShopType(shortDescriptionSchema),
  longDescription: perShopType(longDescriptionSchema),
});
export type ProductTranslationInput = z.input<
  typeof productTranslationInputSchema
>;
export type ProductTranslation = z.output<typeof productTranslationInputSchema>;

/** A product's texts in every other language; all empty where none is saved. */
export type ProductTranslations = Record<TranslationLocale, ProductTranslation>;

/**
 * The texts a shop of this type shows in another language: each field
 * takes the translation (the type's version, else the first filled one),
 * and the German text where the translation has none.
 */
export function translatedProductText(
  product: Pick<Product, 'name' | 'shortDescription' | 'longDescription'>,
  translation: ProductTranslation | null | undefined,
  type: ShopType,
): ProductText {
  const source = productText(product, type);
  if (!translation) return source;
  const translated = productText(translation, type);
  return {
    name: translated.name || source.name,
    shortDescription: translated.shortDescription || source.shortDescription,
    longDescription: translated.longDescription || source.longDescription,
  };
}

/** The HTML tags the descriptions may use (the editor's formatting). */
export const DESCRIPTION_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
] as const;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * How many characters of text a description's HTML shows: tags left out,
 * entities counted as one character. Used for the short description's limit
 * in the admin and the API alike.
 */
export function htmlTextLength(html: string): number {
  return (
    html
      // A tag starts with a letter, / or ! ("a < b" in plain text is text).
      .replace(/<[a-z/!][^>]*>/gi, '')
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) =>
        name.startsWith('#') || name.toLowerCase() in ENTITIES ? '_' : entity,
      ).length
  );
}
