import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  wordpressConnectionInputSchema,
  type WordPressConnection,
  type WordPressConnectionAnswer,
  type WordPressConnectionInputData,
  type WordPressConnectionTest,
  type WordPressPreview,
  type WordPressCategorySendInput,
  type WordPressCategorySendPreview,
  type WordPressCategorySendResult,
  wordpressCategorySendInputSchema,
  wordpressProductSendInputSchema,
  type WordPressProductRun,
  type WordPressProductSendInput,
} from '@ecomshop/shared';
import { AccessPolicy } from '../auth/access.policy.js';
import { WordPressConnectionsService } from './wordpress-connections.service.js';
import { WordPressCategorySendService } from './wordpress-category-send.service.js';
import { WordPressPreviewService } from './wordpress-preview.service.js';
import { WordPressProductSendService } from './wordpress-product-send.service.js';

/**
 * A shop's WordPress (WooCommerce) site. Admins only: the keys can change
 * the shop's products there.
 */
@Controller('shops/:shopId/wordpress')
@Can(AccessPolicy, 'admin')
export class WordPressController {
  constructor(
    private readonly connections: WordPressConnectionsService,
    private readonly previews: WordPressPreviewService,
    private readonly categorySends: WordPressCategorySendService,
    private readonly productSends: WordPressProductSendService,
  ) {}

  /** The connection, without its keys (`{ connection: null }` for none). */
  @Get()
  async get(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<WordPressConnectionAnswer> {
    return { connection: await this.connections.get(shopId) };
  }

  /** Connects the shop or changes the connection (empty keys: kept). */
  @Put()
  save(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({
      schema: wordpressConnectionInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: WordPressConnectionInputData,
  ): Promise<WordPressConnection> {
    return this.connections.save(shopId, body);
  }

  @Delete()
  @HttpCode(204)
  remove(@Param('shopId', ParseUUIDPipe) shopId: string): Promise<void> {
    return this.connections.remove(shopId);
  }

  /** Reads the site with the saved keys; changes nothing there. */
  @Post('test')
  @HttpCode(200)
  test(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<WordPressConnectionTest> {
    return this.connections.test(shopId);
  }

  /**
   * How this shop's products and categories would take over WooCommerce's
   * (by SKU, and by category names from the top). Reads only.
   */
  @Get('preview')
  preview(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<WordPressPreview> {
    return this.previews.preview(shopId);
  }

  /** What sending this shop's categories would do there. Reads only. */
  @Get('categories/send')
  categorySendPreview(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<WordPressCategorySendPreview> {
    return this.categorySends.preview(shopId);
  }

  /**
   * Sends this shop's categories to WooCommerce, as the preview with this
   * `fingerprint` showed (409 when something changed since).
   */
  @Post('categories/send')
  @HttpCode(200)
  sendCategories(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({
      schema: wordpressCategorySendInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: WordPressCategorySendInput,
  ): Promise<WordPressCategorySendResult> {
    return this.categorySends.send(shopId, body.fingerprint);
  }

  /** The shop's latest product sends, newest first. */
  @Get('products/runs')
  async productRuns(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<{ runs: WordPressProductRun[] }> {
    return { runs: await this.productSends.runs(shopId) };
  }

  /** The shop's running product send (null: none). */
  @Get('products/runs/current')
  async currentProductRun(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<{ run: WordPressProductRun | null }> {
    return { run: await this.productSends.current(shopId) };
  }

  /** Starts sending the shop's products in the background. */
  @Post('products/runs')
  @HttpCode(202)
  startProductRun(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({
      schema: wordpressProductSendInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: WordPressProductSendInput,
  ): Promise<WordPressProductRun> {
    return this.productSends.start(shopId, body.kind);
  }

  /** Asks the running send to stop after its current batch. */
  @Post('products/runs/current/stop')
  @HttpCode(200)
  async stopProductRun(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<{ run: WordPressProductRun | null }> {
    return { run: await this.productSends.stop(shopId) };
  }
}
