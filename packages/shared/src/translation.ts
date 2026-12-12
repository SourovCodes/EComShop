import { z } from 'zod';
import { CATEGORY_NAME_MAX } from './category.js';
import {
  TRANSLATION_LANGUAGES,
  type ShopType,
  type TranslationLanguage,
} from './constants.js';

// Translations of what the catalog holds (products' and categories' texts)
// into the storefront's other languages. Nothing here makes them: they are
// typed in the admin or sent by a translation tool through the same
// endpoints. Anything left empty shows the catalog's own text.

export const translationLanguageSchema = z.enum(TRANSLATION_LANGUAGES);

/** A text in its three versions, one per shop type. */
export type TextVersions = Record<ShopType, string>;

/**
 * How long a translated text may be. More room than the product form
 * gives the catalog's own texts: Kontor's are not held to the form's
 * limits (its short descriptions run past 1000 characters), and the same
 * text is often longer in another language.
 */
export const TRANSLATION_NAME_MAX = 300;
/** Characters of HTML, for either description. */
export const TRANSLATION_DESCRIPTION_MAX_LENGTH = 50_000;

function versions(max: number) {
  const text = z.string().trim().max(max, 'The text is too long');
  return z.object({ b2c: text, b2b: text, edu: text });
}

/**
 * A product's texts in one language (PUT /products/:id/translations/:language),
 * shaped like the product's own: one version per shop type, any of them
 * empty. Saving replaces all of them; all empty removes the translation.
 * The descriptions are HTML, cleaned by the API like the product's.
 */
export const productTranslationInputSchema = z.object({
  name: versions(TRANSLATION_NAME_MAX),
  shortDescription: versions(TRANSLATION_DESCRIPTION_MAX_LENGTH),
  longDescription: versions(TRANSLATION_DESCRIPTION_MAX_LENGTH),
});
export type ProductTranslationInput = z.input<
  typeof productTranslationInputSchema
>;
export type ProductTranslationInputData = z.output<
  typeof productTranslationInputSchema
>;

export type ProductTexts = {
  name: TextVersions;
  shortDescription: TextVersions;
  longDescription: TextVersions;
};

/** A product's texts in one language, as stored. */
export type ProductTranslation = ProductTexts & {
  /**
   * The product's own texts changed after this was saved: it may no
   * longer say the same. Saving it again (changed or not) clears this.
   */
  outdated: boolean;
  /** ISO time it was last saved. */
  updatedAt: string;
};

/** GET /products/:id/translations */
export type ProductTranslations = {
  /** The product's own texts, to translate from. */
  source: ProductTexts;
  /** Null for a language with no translation. */
  translations: Record<TranslationLanguage, ProductTranslation | null>;
};

export const TRANSLATION_TODO_PAGE_SIZE = 50;
export const TRANSLATION_TODO_PAGE_MAX = 100;

/** ?language=&offset=&limit= for GET /products/translations/todo. */
export const translationTodoQuerySchema = z.object({
  language: translationLanguageSchema,
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(TRANSLATION_TODO_PAGE_MAX)
    .default(TRANSLATION_TODO_PAGE_SIZE),
});
export type TranslationTodoQueryData = z.output<
  typeof translationTodoQuerySchema
>;

/** An active product to translate, with the texts to translate from. */
export type TranslationTodoItem = ProductTexts & {
  id: string;
  sku: string;
  /** No translation yet, or one made from texts that changed since. */
  status: 'missing' | 'outdated';
};

export type TranslationTodoPage = {
  items: TranslationTodoItem[];
  /** Active products still to translate into the language. */
  total: number;
  /** Where the next page starts; null after the last one. */
  nextOffset: number | null;
};

const categoryName = z.string().trim().max(CATEGORY_NAME_MAX).default('');

/**
 * A category's name in the other languages (PUT
 * /shops/:shopId/category-translations/:categoryId); empty or left out for
 * none. Saving replaces all of them.
 */
export const categoryTranslationInputSchema = z.object({
  fr: categoryName,
  it: categoryName,
  en: categoryName,
});
export type CategoryTranslationInput = z.input<
  typeof categoryTranslationInputSchema
>;
export type CategoryTranslationInputData = z.output<
  typeof categoryTranslationInputSchema
>;

/** A category's translated names (GET /shops/:shopId/category-translations). */
export type CategoryTranslations = {
  categoryId: string;
  /** Its own name, to translate from. */
  name: string;
  /** '' for a language with no translation. */
  translations: Record<TranslationLanguage, string>;
  /** Languages whose translation was made from another name than today's. */
  outdated: TranslationLanguage[];
};
