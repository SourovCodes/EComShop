import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  kontorSyncInputSchema,
  type KontorCategoryPreviewAnswer,
  type KontorCategorySyncResult,
  type KontorSyncInput,
} from '@ecomshop/shared';
import { KontorCategoriesService } from './kontor-categories.service.js';

/** A shop's link to Kontor (the CRM). Admin only: the global guard. */
@Controller('shops/:shopId/kontor')
export class KontorController {
  constructor(private readonly categories: KontorCategoriesService) {}

  /** Kontor's categories for the shop, and what a sync would change. */
  @Get('categories')
  previewCategories(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<KontorCategoryPreviewAnswer> {
    return this.categories.preview(shopId);
  }

  /**
   * Applies what the preview shows (read from Kontor again), in one
   * transaction; 409 while something here stops it.
   */
  @Post('categories/sync')
  @HttpCode(200)
  syncCategories(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({
      schema: kontorSyncInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: KontorSyncInput,
  ): Promise<KontorCategorySyncResult> {
    return this.categories.sync(shopId, body.fingerprint);
  }
}
