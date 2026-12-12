import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  categoryTranslationInputSchema,
  type CategoryTranslationInputData,
  type CategoryTranslations,
} from '@ecomshop/shared';
import { AccessPolicy, shopParam } from '../auth/access.policy.js';
import { CategoryTranslationsService } from './category-translations.service.js';

/** A shop's categories' names in the other languages: the shop's managers. */
@Controller('shops/:shopId/category-translations')
export class CategoryTranslationsController {
  constructor(private readonly translations: CategoryTranslationsService) {}

  @Get()
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  list(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<CategoryTranslations[]> {
    return this.translations.list(shopId);
  }

  /** Replaces the category's names in every language ('' or left out: none). */
  @Put(':categoryId')
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  save(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body({
      schema: categoryTranslationInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: CategoryTranslationInputData,
  ): Promise<CategoryTranslations> {
    return this.translations.save(shopId, categoryId, body);
  }
}
