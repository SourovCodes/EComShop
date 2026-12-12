import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  LONG_DESCRIPTION_MAX_LENGTH,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_LANGUAGES,
  type ProductTexts,
  type ProductTranslation,
  type ProductTranslationInputData,
  type ProductTranslations,
  type TextVersions,
  type TranslationLanguage,
  type TranslationTodoPage,
  type TranslationTodoQueryData,
} from '@ecomshop/shared';
import { and, asc, count, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { productTranslations, products } from '../db/schema.js';
import { cleanDescription } from './description.js';

/**
 * Products' texts in the storefront's other languages. Nothing here
 * translates: the admin, or a translation tool, saves them. Products from
 * Kontor have them too (Kontor owns only the catalog's own texts).
 */
@Injectable()
export class ProductTranslationsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** The product's own texts and its translations, by language. */
  async get(productId: string): Promise<ProductTranslations> {
    const [product] = await this.db
      .select({ ...sourceColumns, hash: sourceHash })
      .from(products)
      .where(eq(products.id, productId));
    if (!product) throw notFound();
    const rows = await this.db
      .select()
      .from(productTranslations)
      .where(eq(productTranslations.productId, productId));
    const translations = Object.fromEntries(
      TRANSLATION_LANGUAGES.map((language) => [language, null]),
    ) as ProductTranslations['translations'];
    for (const row of rows) {
      translations[row.language] = toTranslation(row, product.hash);
    }
    return { source: toTexts(product), translations };
  }

  /**
   * Saves the product's texts in a language, replacing what was there;
   * with every text empty, removes the translation (answers null).
   */
  async save(
    productId: string,
    language: TranslationLanguage,
    input: ProductTranslationInputData,
  ): Promise<ProductTranslation | null> {
    const short = cleanVersions(input.shortDescription);
    const long = cleanVersions(input.longDescription);
    // Cleaning adds rel="…" to links, so the HTML can grow past the limit.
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
    const key = and(
      eq(productTranslations.productId, productId),
      eq(productTranslations.language, language),
    );
    return this.db.transaction(async (tx) => {
      // Locked, so the hash stored is of the texts as they are now.
      const [product] = await tx
        .select({ hash: sourceHash })
        .from(products)
        .where(eq(products.id, productId))
        .for('share');
      if (!product) throw notFound();
      if (Object.values(texts).every((text) => text === '')) {
        await tx.delete(productTranslations).where(key);
        return null;
      }
      const [row] = await tx
        .insert(productTranslations)
        .values({ productId, language, ...texts, sourceHash: product.hash })
        .onConflictDoUpdate({
          target: [productTranslations.productId, productTranslations.language],
          set: { ...texts, sourceHash: product.hash, updatedAt: new Date() },
        })
        .returning();
      return toTranslation(row, product.hash);
    });
  }

  /**
   * Active products with no translation in the language, or one made from
   * texts that changed since, with the texts to translate from. By SKU,
   * so the pages stay put while a tool works through them from the end;
   * working from the start, ask for offset 0 again after saving a page.
   */
  async todo(query: TranslationTodoQueryData): Promise<TranslationTodoPage> {
    const join = and(
      eq(productTranslations.productId, products.id),
      eq(productTranslations.language, query.language),
    );
    const where = and(
      eq(products.active, true),
      or(
        isNull(productTranslations.productId),
        ne(productTranslations.sourceHash, sourceHash),
      ),
    );
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          ...sourceColumns,
          id: products.id,
          sku: products.sku,
          translated: productTranslations.productId,
        })
        .from(products)
        .leftJoin(productTranslations, join)
        .where(where)
        .orderBy(sql`lower(${products.sku})`, asc(products.id))
        .limit(query.limit)
        .offset(query.offset),
      this.db
        .select({ total: count() })
        .from(products)
        .leftJoin(productTranslations, join)
        .where(where),
    ]);
    const next = query.offset + rows.length;
    return {
      items: rows.map((row) => ({
        id: row.id,
        sku: row.sku,
        ...toTexts(row),
        status: row.translated ? 'outdated' : 'missing',
      })),
      total,
      nextOffset: rows.length === query.limit && next < total ? next : null,
    };
  }
}

/** The product's own nine texts. */
const sourceColumns = {
  nameB2c: products.nameB2c,
  nameB2b: products.nameB2b,
  nameEdu: products.nameEdu,
  shortDescriptionB2c: products.shortDescriptionB2c,
  shortDescriptionB2b: products.shortDescriptionB2b,
  shortDescriptionEdu: products.shortDescriptionEdu,
  longDescriptionB2c: products.longDescriptionB2c,
  longDescriptionB2b: products.longDescriptionB2b,
  longDescriptionEdu: products.longDescriptionEdu,
};

/**
 * A hash of the product's own texts: a translation keeps the one it was
 * saved under, and is outdated once the product's is another. The texts
 * are joined with a character none of them contains.
 */
const sourceHash = sql<string>`md5(concat_ws(chr(31), ${products.nameB2c}, ${products.nameB2b}, ${products.nameEdu}, ${products.shortDescriptionB2c}, ${products.shortDescriptionB2b}, ${products.shortDescriptionEdu}, ${products.longDescriptionB2c}, ${products.longDescriptionB2b}, ${products.longDescriptionEdu}))`;

type TextRow = Record<keyof typeof sourceColumns, string>;

function toTexts(row: TextRow): ProductTexts {
  return {
    name: { b2c: row.nameB2c, b2b: row.nameB2b, edu: row.nameEdu },
    shortDescription: {
      b2c: row.shortDescriptionB2c,
      b2b: row.shortDescriptionB2b,
      edu: row.shortDescriptionEdu,
    },
    longDescription: {
      b2c: row.longDescriptionB2c,
      b2b: row.longDescriptionB2b,
      edu: row.longDescriptionEdu,
    },
  };
}

function toTranslation(
  row: typeof productTranslations.$inferSelect,
  hash: string,
): ProductTranslation {
  return {
    ...toTexts(row),
    outdated: row.sourceHash !== hash,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function cleanVersions(versions: TextVersions): TextVersions {
  return {
    b2c: cleanDescription(versions.b2c),
    b2b: cleanDescription(versions.b2b),
    edu: cleanDescription(versions.edu),
  };
}

function tooLong(versions: TextVersions, max: number): boolean {
  return Object.values(versions).some((html) => html.length > max);
}

function notFound() {
  return new NotFoundException('Product not found');
}
