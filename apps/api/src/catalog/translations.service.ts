import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  LONG_DESCRIPTION_MAX_LENGTH,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_LOCALES,
  type CategoryTranslation,
  type CategoryTranslations,
  type ProductTranslation,
  type ProductTranslations,
  type TranslationLocale,
} from '@ecomshop/shared';
import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  categories,
  categoryTranslations,
  productTranslations,
  products,
} from '../db/schema.js';
import { FOREIGN_KEY_VIOLATION, pgErrorCode } from './db-errors.js';
import { cleanVersions, tooLong } from './products.service.js';

type ProductTranslationRow = typeof productTranslations.$inferSelect;

/**
 * Products' and categories' texts in the other languages (fr, it, en).
 * German stays on the product or category itself. Texts are entered, never
 * generated here; a language with nothing filled in has no row.
 */
@Injectable()
export class TranslationsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** A product's texts in every other language, empty where none is saved. */
  async ofProduct(productId: string): Promise<ProductTranslations> {
    await this.assertProduct(productId);
    const rows = await this.db
      .select()
      .from(productTranslations)
      .where(eq(productTranslations.productId, productId));
    return perLocale((locale) =>
      toProductTranslation(rows.find((row) => row.locale === locale)),
    );
  }

  /**
   * Replaces a product's texts in one language (all empty: none). Also for
   * a product from Kontor, which owns only the German texts.
   */
  async saveForProduct(
    productId: string,
    locale: TranslationLocale,
    input: ProductTranslation,
  ): Promise<ProductTranslation> {
    const short = cleanVersions(input.shortDescription);
    const long = cleanVersions(input.longDescription);
    // Cleaning can make the HTML longer (see toColumns in products.service).
    if (tooLong(short, SHORT_DESCRIPTION_MAX_LENGTH)) {
      throw new BadRequestException('The short description is too long');
    }
    if (tooLong(long, LONG_DESCRIPTION_MAX_LENGTH)) {
      throw new BadRequestException('The long description is too long');
    }
    const texts = {
      nameB2c: input.name.b2c,
      nameB2b: input.name.b2b,
      nameEdu: input.name.edu,
      shortDescriptionB2c: short.b2c,
      shortDescriptionB2b: short.b2b,
      shortDescriptionEdu: short.edu,
      longDescriptionB2c: long.b2c,
      longDescriptionB2b: long.b2b,
      longDescriptionEdu: long.edu,
    };
    await this.assertProduct(productId);
    const key = and(
      eq(productTranslations.productId, productId),
      eq(productTranslations.locale, locale),
    );
    if (Object.values(texts).every((text) => text === '')) {
      await this.db.delete(productTranslations).where(key);
      return toProductTranslation(undefined);
    }
    const [row] = await this.db
      .insert(productTranslations)
      .values({ productId, locale, ...texts })
      .onConflictDoUpdate({
        target: [productTranslations.productId, productTranslations.locale],
        set: { ...texts, updatedAt: new Date() },
      })
      .returning();
    return toProductTranslation(row);
  }

  /** A category's name in every other language, empty where none is saved. */
  async ofCategory(
    shopId: string,
    categoryId: string,
  ): Promise<CategoryTranslations> {
    await this.assertCategory(shopId, categoryId);
    const rows = await this.db
      .select()
      .from(categoryTranslations)
      .where(eq(categoryTranslations.categoryId, categoryId));
    return perLocale((locale) => ({
      name: rows.find((row) => row.locale === locale)?.name ?? '',
    }));
  }

  /** Sets a category's name in one language (empty: none). */
  async saveForCategory(
    shopId: string,
    categoryId: string,
    locale: TranslationLocale,
    input: CategoryTranslation,
  ): Promise<CategoryTranslation> {
    await this.assertCategory(shopId, categoryId);
    if (input.name === '') {
      await this.db
        .delete(categoryTranslations)
        .where(
          and(
            eq(categoryTranslations.categoryId, categoryId),
            eq(categoryTranslations.locale, locale),
          ),
        );
      return { name: '' };
    }
    try {
      await this.db
        .insert(categoryTranslations)
        .values({ categoryId, locale, name: input.name })
        .onConflictDoUpdate({
          target: [
            categoryTranslations.categoryId,
            categoryTranslations.locale,
          ],
          set: { name: input.name, updatedAt: new Date() },
        });
    } catch (error) {
      // Deleted since the check above (by an admin or a Kontor sync).
      if (pgErrorCode(error) === FOREIGN_KEY_VIOLATION) {
        throw categoryNotFound();
      }
      throw error;
    }
    return { name: input.name };
  }

  private async assertProduct(productId: string) {
    const [row] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId));
    if (!row) throw new NotFoundException('Product not found');
  }

  private async assertCategory(shopId: string, categoryId: string) {
    const [row] = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.shopId, shopId)));
    if (!row) throw categoryNotFound();
  }
}

function categoryNotFound() {
  return new NotFoundException('Category not found');
}

function perLocale<T>(
  value: (locale: TranslationLocale) => T,
): Record<TranslationLocale, T> {
  return Object.fromEntries(
    TRANSLATION_LOCALES.map((locale) => [locale, value(locale)]),
  ) as Record<TranslationLocale, T>;
}

/** A stored row (or none) as the API answers it. */
export function toProductTranslation(
  row: ProductTranslationRow | undefined,
): ProductTranslation {
  return {
    name: {
      b2c: row?.nameB2c ?? '',
      b2b: row?.nameB2b ?? '',
      edu: row?.nameEdu ?? '',
    },
    shortDescription: {
      b2c: row?.shortDescriptionB2c ?? '',
      b2b: row?.shortDescriptionB2b ?? '',
      edu: row?.shortDescriptionEdu ?? '',
    },
    longDescription: {
      b2c: row?.longDescriptionB2c ?? '',
      b2b: row?.longDescriptionB2b ?? '',
      edu: row?.longDescriptionEdu ?? '',
    },
  };
}
