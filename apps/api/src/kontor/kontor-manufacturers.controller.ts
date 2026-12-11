import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  kontorSyncInputSchema,
  type KontorManufacturerPreviewAnswer,
  type KontorManufacturerSyncResult,
  type KontorSyncInput,
} from '@ecomshop/shared';
import { KontorManufacturersService } from './kontor-manufacturers.service.js';
import { AccessPolicy } from '../auth/access.policy.js';

/** Manufacturers from Kontor (the CRM). Admin only: the global guard. */
@Controller('kontor/manufacturers')
@Can(AccessPolicy, 'admin')
export class KontorManufacturersController {
  constructor(private readonly manufacturers: KontorManufacturersService) {}

  /** Kontor's manufacturers, and what a sync would change. */
  @Get()
  preview(): Promise<KontorManufacturerPreviewAnswer> {
    return this.manufacturers.preview();
  }

  /** Applies what the preview shows (read from Kontor again). */
  @Post('sync')
  @HttpCode(200)
  sync(
    @Body({
      schema: kontorSyncInputSchema,
      pipes: [new StandardSchemaValidationPipe()],
    })
    body: KontorSyncInput,
  ): Promise<KontorManufacturerSyncResult> {
    return this.manufacturers.sync(body.fingerprint);
  }
}
