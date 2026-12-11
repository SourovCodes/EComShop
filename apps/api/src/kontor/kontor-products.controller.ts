import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  kontorSettingsSchema,
  kontorSyncStartSchema,
  type KontorImageLeftOut,
  type KontorSettings,
  type KontorSettingsAnswer,
  type KontorSyncKind,
  type KontorSyncRun,
} from '@ecomshop/shared';
import { KontorProductSyncService } from './kontor-product-sync.service.js';
import { AccessPolicy } from '../auth/access.policy.js';

const validStart = {
  schema: kontorSyncStartSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validSettings = {
  schema: kontorSettingsSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/**
 * The Kontor product sync, which runs in the background. Admin only: the
 * global guard.
 */
@Controller('kontor')
@Can(AccessPolicy, 'admin')
export class KontorProductsController {
  constructor(private readonly sync: KontorProductSyncService) {}

  /** The latest runs, newest first. */
  @Get('products/runs')
  runs(): Promise<KontorSyncRun[]> {
    return this.sync.runs();
  }

  /** Kontor images left out until they're fixed in Kontor, and why. */
  @Get('products/images-left-out')
  imagesLeftOut(): Promise<KontorImageLeftOut[]> {
    return this.sync.imagesLeftOut();
  }

  /**
   * The running sync, or null (wrapped: Nest sends a bare null as an
   * empty body).
   */
  @Get('products/runs/current')
  async current(): Promise<{ run: KontorSyncRun | null }> {
    return { run: await this.sync.current() };
  }

  /** Starts a sync (409 while one runs); it goes on in the background. */
  @Post('products/runs')
  @HttpCode(202)
  start(
    @Body(validStart) body: { kind: KontorSyncKind },
  ): Promise<KontorSyncRun> {
    return this.sync.start(body.kind, 'manual');
  }

  /** Asks the running sync to stop; it does between steps. */
  @Post('products/runs/current/stop')
  @HttpCode(200)
  async stop(): Promise<{ run: KontorSyncRun | null }> {
    return { run: await this.sync.stop() };
  }

  @Get('settings')
  settings(): Promise<KontorSettingsAnswer> {
    return this.sync.settings();
  }

  @Put('settings')
  setSettings(
    @Body(validSettings) body: KontorSettings,
  ): Promise<KontorSettingsAnswer> {
    return this.sync.setSettings(body);
  }
}
