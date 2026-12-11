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
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  kontorSyncInputSchema,
  type KontorCategoryPreviewAnswer,
  type KontorCategorySyncResult,
  type KontorSendPreviewAnswer,
  type KontorSendResult,
  type KontorSyncInput,
} from '@ecomshop/shared';
import { KontorCategoriesService } from './kontor-categories.service.js';
import { KontorCategorySendService } from './kontor-category-send.service.js';
import { AccessPolicy, shopParam } from '../auth/access.policy.js';
import type { AdminUser } from '../auth/auth.types.js';

/** A shop's link to Kontor (the CRM). Admin only: the global guard. */
@Controller('shops/:shopId/kontor')
@Can(AccessPolicy, 'shop', shopParam('shopId'))
export class KontorController {
  constructor(
    private readonly categories: KontorCategoriesService,
    private readonly sending: KontorCategorySendService,
  ) {}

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

  /** What sending the shop's categories to Kontor would change there. */
  @Get('categories/send')
  previewSend(
    @CurrentUser() user: AdminUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<KontorSendPreviewAnswer> {
    return this.sending.preview(shopId, user);
  }

  /**
   * Replaces the shop's category tree in Kontor with this one, as the
   * preview showed it; 403 outside production, 409 when something changed.
   */
  @Post('categories/send')
  @HttpCode(200)
  sendCategories(
    @CurrentUser() user: AdminUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({
      schema: kontorSyncInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: KontorSyncInput,
  ): Promise<KontorSendResult> {
    return this.sending.send(shopId, body.fingerprint, user);
  }
}
