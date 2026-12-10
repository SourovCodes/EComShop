import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { KontorCategoryPreviewAnswer } from '@ecomshop/shared';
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
}
