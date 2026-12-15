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

/**
 * What was typed into one language, only the texts touched: everything
 * else shows (and keeps) what is saved, also when that changes meanwhile
 * (another admin, the translation tool).
 */
export type FieldEdits = Partial<
  Record<TextField, Partial<Record<ShopType, string>>>
>;
export type Edits = Partial<Record<TranslationLocale, FieldEdits>>;

/** Whether nothing is filled in for a language. */
export function isEmptyTranslation(translation: ProductTranslation): boolean {
  return TEXT_FIELDS.every((field) =>
    SHOP_TYPES.every((type) => translation[field][type].trim() === ''),
  );
}

/** One more typed text, on top of the earlier ones. */
export function withEdit(
  edits: Edits,
  locale: TranslationLocale,
  field: TextField,
  type: ShopType,
  value: string,
): Edits {
  return {
    ...edits,
    [locale]: {
      ...edits[locale],
      [field]: { ...edits[locale]?.[field], [type]: value },
    },
  };
}

/** The typed texts that differ from the saved ones (typed back: none). */
export function pendingEdits(
  saved: ProductTranslation,
  edits: FieldEdits | undefined,
): FieldEdits {
  const pending: FieldEdits = {};
  for (const field of TEXT_FIELDS) {
    for (const type of SHOP_TYPES) {
      const value = edits?.[field]?.[type];
      if (value !== undefined && value !== saved[field][type]) {
        pending[field] = { ...pending[field], [type]: value };
      }
    }
  }
  return pending;
}

/** A language's texts with the typed ones on top. */
export function withEdits(
  translation: ProductTranslation,
  edits: FieldEdits | undefined,
): ProductTranslation {
  const text = (field: TextField) => ({
    ...translation[field],
    ...edits?.[field],
  });
  return {
    name: text('name'),
    shortDescription: text('shortDescription'),
    longDescription: text('longDescription'),
  };
}

/** The languages with typed texts that differ from the saved ones. */
export function changedLocales(
  saved: ProductTranslations,
  edits: Edits,
): TranslationLocale[] {
  return TRANSLATION_LOCALES.filter(
    (locale) =>
      Object.keys(pendingEdits(saved[locale], edits[locale])).length > 0,
  );
}

/**
 * The edits left after `sent` was saved: only what was typed since (a text
 * still as it was sent is saved now, whatever the server made of it).
 */
export function editsSince(
  edits: FieldEdits | undefined,
  sent: FieldEdits,
): FieldEdits {
  const left: FieldEdits = {};
  for (const field of TEXT_FIELDS) {
    for (const type of SHOP_TYPES) {
      const value = edits?.[field]?.[type];
      if (value !== undefined && value !== sent[field]?.[type]) {
        left[field] = { ...left[field], [type]: value };
      }
    }
  }
  return left;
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
