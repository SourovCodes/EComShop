import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseFilePipe,
  ParseUUIDPipe,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { PRODUCT_IMAGE_MAX_BYTES, type Manufacturer } from '@ecomshop/shared';
import { ManufacturersService } from './manufacturers.service.js';
import { AccessPolicy } from '../auth/access.policy.js';

/**
 * Manufacturers, from Kontor (the CRM). No create, rename or delete:
 * POST /kontor/manufacturers/sync changes them. Anyone signed in reads
 * them; only admins set their pictures.
 */
@Controller('manufacturers')
export class ManufacturersController {
  constructor(private readonly manufacturers: ManufacturersService) {}

  /** Every manufacturer by name, with how many products have it. */
  @Get()
  @Can(AccessPolicy, 'signedIn')
  list(): Promise<Manufacturer[]> {
    return this.manufacturers.list();
  }

  /**
   * Sets or replaces its picture: multipart/form-data with one `file`
   * (JPEG, PNG, WebP or SVG, up to 20 MB, as for product images).
   */
  @Put(':id/image')
  @Can(AccessPolicy, 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1, fields: 0 },
    }),
  )
  setImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile(new ParseFilePipe()) file: { buffer: Buffer },
  ): Promise<Manufacturer> {
    return this.manufacturers.setImage(id, file.buffer);
  }

  @Delete(':id/image')
  @Can(AccessPolicy, 'admin')
  @HttpCode(204)
  removeImage(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.manufacturers.removeImage(id);
  }
}
