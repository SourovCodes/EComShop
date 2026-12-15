import {
  type ProductTranslation,
  type ProductTranslations,
  productTranslationInputSchema,
} from '@ecomshop/shared';
import {
  SHOP_TYPES,
  type ShopType,
  TRANSLATION_LOCALES,
  type TranslationLocale,
} from '@ecomshop/shared/constants';

export const TEXT_FIELDS = [
  'name',
  'shortDescription',
  'longDescription',
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** Whether nothing is filled in for a language. */
export function isEmptyTranslation(translation: ProductTranslation): boolean {
  return TEXT_FIELDS.every((field) =>
    SHOP_TYPES.every((type) => translation[field][type].trim() === ''),
  );
}

/**
 * The languages whose typed texts differ from the saved ones (typing a
 * text back to what it was counts as unchanged).
 */
export function changedLocales(
  saved: ProductTranslations,
  edits: Partial<Record<TranslationLocale, ProductTranslation>>,
): TranslationLocale[] {
  return TRANSLATION_LOCALES.filter((locale) => {
    const edit = edits[locale];
    return (
      edit !== undefined &&
      TEXT_FIELDS.some((field) =>
        SHOP_TYPES.some(
          (type) => edit[field][type] !== saved[locale][field][type],
        ),
      )
    );
  });
}

type Errors = Record<TextField, Partial<Record<ShopType, string>>>;

/** The first problem with each text of a language, as the API would see it. */
export function fieldErrors(translation: ProductTranslation): Errors {
  const errors: Errors = {
    name: {},
    shortDescription: {},
    longDescription: {},
  };
  const parsed = productTranslationInputSchema.safeParse(translation);
  if (parsed.success) return errors;
  for (const issue of parsed.error.issues) {
    const [field, type] = issue.path as [TextField, ShopType];
    if (field in errors && errors[field][type] === undefined) {
      errors[field][type] =
        field === 'name' ? 'Up to 200 characters' : issue.message;
    }
  }
  return errors;
}
