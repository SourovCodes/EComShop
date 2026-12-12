import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { CategoryProductsService } from './category-products.service.js';
import { CategoryTranslationsController } from './category-translations.controller.js';
import { CategoryTranslationsService } from './category-translations.service.js';
import { ManufacturersController } from './manufacturers.controller.js';
import { ManufacturersService } from './manufacturers.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductTranslationsController } from './product-translations.controller.js';
import { ProductTranslationsService } from './product-translations.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

/** Shops, products, their images, the shops' categories and manufacturers. */
@Module({
  controllers: [
    ShopsController,
    // Before ProductsController: /products/translations/… isn't an id.
    ProductTranslationsController,
    ProductsController,
    ProductImagesController,
    CategoriesController,
    CategoryTranslationsController,
    ManufacturersController,
  ],
  providers: [
    ShopsService,
    ProductsService,
    ProductImagesService,
    CategoriesService,
    CategoryProductsService,
    CategoryTranslationsService,
    ProductTranslationsService,
    ManufacturersService,
  ],
  // The Kontor product sync stores Kontor's images through it.
  exports: [ProductImagesService],
})
export class CatalogModule {}
