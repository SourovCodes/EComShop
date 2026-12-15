import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { CategoryProductsService } from './category-products.service.js';
import { ManufacturersController } from './manufacturers.controller.js';
import { ManufacturersService } from './manufacturers.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';
import { TranslationsService } from './translations.service.js';

/** Shops, products, their images, the shops' categories and manufacturers. */
@Module({
  controllers: [
    ShopsController,
    ProductsController,
    ProductImagesController,
    CategoriesController,
    ManufacturersController,
  ],
  providers: [
    ShopsService,
    ProductsService,
    ProductImagesService,
    CategoriesService,
    CategoryProductsService,
    ManufacturersService,
    TranslationsService,
  ],
  // The Kontor product sync stores Kontor's images through it.
  exports: [ProductImagesService],
})
export class CatalogModule {}
