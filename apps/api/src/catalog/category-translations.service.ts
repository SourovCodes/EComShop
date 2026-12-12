import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  TRANSLATION_LANGUAGES,
  type CategoryTranslationInputData,
  type CategoryTranslations,
} from '@ecomshop/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { categories, categoryTranslations, shops } from '../db/schema.js';

/**
 * Categories' names in the storefront's other languages, saved by the
 * admin or a translation tool. Categories from Kontor have them too.
 */
@Injectable()
export class CategoryTranslationsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** Every category of the shop with its translated names, by id. */
  async list(shopId: string): Promise<CategoryTranslations[]> {
    const [shop] = await this.db
      .select({ id: shops.id })
      .from(shops)
      .where(eq(shops.id, shopId));
    if (!shop) throw new NotFoundException('Shop not found');
    return this.read(eq(categories.shopId, shopId));
  }

  /** Replaces the category's translated names; an empty one is removed. */
  async save(
    shopId: string,
    categoryId: string,
    input: CategoryTranslationInputData,
  ): Promise<CategoryTranslations> {
    await this.db.transaction(async (tx) => {
      const [category] = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(
          and(eq(categories.id, categoryId), eq(categories.shopId, shopId)),
        )
        .for('share');
      if (!category) throw new NotFoundException('Category not found');
      const filled = TRANSLATION_LANGUAGES.filter((language) =>
        Boolean(input[language]),
      );
      const empty = TRANSLATION_LANGUAGES.filter(
        (language) => !input[language],
      );
      if (empty.length > 0) {
        await tx
          .delete(categoryTranslations)
          .where(
            and(
              eq(categoryTranslations.categoryId, categoryId),
              inArray(categoryTranslations.language, empty),
            ),
          );
      }
      for (const language of filled) {
        const values = { name: input[language], sourceName: category.name };
        await tx
          .insert(categoryTranslations)
          .values({ categoryId, language, ...values })
          .onConflictDoUpdate({
            target: [
              categoryTranslations.categoryId,
              categoryTranslations.language,
            ],
            set: { ...values, updatedAt: new Date() },
          });
      }
    });
    const [saved] = await this.read(eq(categories.id, categoryId));
    if (!saved) throw new NotFoundException('Category not found');
    return saved;
  }

  private async read(where: ReturnType<typeof eq>) {
    const rows = await this.db
      .select({
        categoryId: categories.id,
        name: categories.name,
        language: categoryTranslations.language,
        translated: categoryTranslations.name,
        sourceName: categoryTranslations.sourceName,
      })
      .from(categories)
      .leftJoin(
        categoryTranslations,
        eq(categoryTranslations.categoryId, categories.id),
      )
      .where(where)
      .orderBy(asc(categories.id));
    const byId = new Map<string, CategoryTranslations>();
    for (const row of rows) {
      let entry = byId.get(row.categoryId);
      if (!entry) {
        entry = {
          categoryId: row.categoryId,
          name: row.name,
          translations: { fr: '', it: '', en: '' },
          outdated: [],
        };
        byId.set(row.categoryId, entry);
      }
      if (row.language && row.translated !== null) {
        entry.translations[row.language] = row.translated;
        if (row.sourceName !== row.name) entry.outdated.push(row.language);
      }
    }
    return [...byId.values()];
  }
}
