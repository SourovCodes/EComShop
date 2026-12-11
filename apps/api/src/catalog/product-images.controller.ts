import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseFilePipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  StandardSchemaValidationPipe,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  productImageAltSchema,
  productImageOrderSchema,
  type ProductImage,
  type ProductImageAltInput,
  type ProductImageOrderInput,
} from '@ecomshop/shared';
import { ProductImagesService } from './product-images.service.js';
import { AccessPolicy } from '../auth/access.policy.js';

const pipes = [new StandardSchemaValidationPipe()];

/**
 * A product's images. Admin only: the global guard requires a signed-in
 * admin. Each call applies at once.
 */
@Controller('products/:productId/images')
export class ProductImagesController {
  constructor(private readonly images: ProductImagesService) {}

  @Get()
  @Can(AccessPolicy, 'signedIn')
  list(
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<ProductImage[]> {
    return this.images.list(productId);
  }

  /** multipart/form-data with one `file`: JPEG, PNG, WebP or SVG (stored as a PNG), up to 20 MB. */
  @Post()
  @Can(AccessPolicy, 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      // Held in memory: it's read, resized and sent on to storage.
      limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1, fields: 0 },
    }),
  )
  add(
    @Param('productId', ParseUUIDPipe) productId: string,
    @UploadedFile(new ParseFilePipe()) file: { buffer: Buffer },
  ): Promise<ProductImage> {
    return this.images.add(productId, file.buffer);
  }

  /** Every image of the product, in the new order: `{ ids: [...] }`. */
  @Put()
  @Can(AccessPolicy, 'admin')
  reorder(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body({ schema: productImageOrderSchema, pipes })
    body: ProductImageOrderInput,
  ): Promise<ProductImage[]> {
    return this.images.reorder(productId, body.ids);
  }

  @Patch(':imageId')
  @Can(AccessPolicy, 'admin')
  setAlt(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Body({ schema: productImageAltSchema, pipes }) body: ProductImageAltInput,
  ): Promise<ProductImage> {
    return this.images.setAlt(productId, imageId, body.alt);
  }

  @Delete(':imageId')
  @Can(AccessPolicy, 'admin')
  @HttpCode(204)
  remove(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ): Promise<void> {
    return this.images.remove(productId, imageId);
  }
}
