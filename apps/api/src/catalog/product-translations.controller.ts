import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  productTranslationInputSchema,
  translationLanguageSchema,
  translationTodoQuerySchema,
  type ProductTranslation,
  type ProductTranslationInputData,
  type ProductTranslations,
  type TranslationLanguage,
  type TranslationTodoPage,
  type TranslationTodoQueryData,
} from '@ecomshop/shared';
import { AccessPolicy } from '../auth/access.policy.js';
import { ProductTranslationsService } from './product-translations.service.js';

const pipes = [new StandardSchemaValidationPipe()];

/**
 * Products' texts in the storefront's other languages. Declared before
 * ProductsController in the module, so "translations" isn't taken for a
 * product's id.
 */
@Controller('products')
export class ProductTranslationsController {
  constructor(private readonly translations: ProductTranslationsService) {}

  /** What is left to translate into a language: ?language=&offset=&limit= */
  @Get('translations/todo')
  @Can(AccessPolicy, 'admin')
  todo(
    @Query({ schema: translationTodoQuerySchema, pipes })
    query: TranslationTodoQueryData,
  ): Promise<TranslationTodoPage> {
    return this.translations.todo(query);
  }

  @Get(':id/translations')
  @Can(AccessPolicy, 'signedIn')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<ProductTranslations> {
    return this.translations.get(id);
  }

  /** Replaces the product's texts in one language; all empty removes them. */
  @Put(':id/translations/:language')
  @Can(AccessPolicy, 'admin')
  async save(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('language', { schema: translationLanguageSchema, pipes })
    language: TranslationLanguage,
    @Body({ schema: productTranslationInputSchema, pipes })
    body: ProductTranslationInputData,
  ): Promise<{ translation: ProductTranslation | null }> {
    // Wrapped: Nest sends a bare null as an empty body.
    return { translation: await this.translations.save(id, language, body) };
  }
}
