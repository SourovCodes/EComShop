import { Module } from '@nestjs/common';
import { ProductImagesController } from './product-images.controller.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

/** Shops, products and their images, managed in the admin panel. */
@Module({
  controllers: [ShopsController, ProductsController, ProductImagesController],
  providers: [ShopsService, ProductsService, ProductImagesService],
})
export class CatalogModule {}
