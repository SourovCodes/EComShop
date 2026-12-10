import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { CategoryProductsService } from './category-products.service.js';
import { ProductImagesController } from './product-images.controller.js';
import { ProductImagesService } from './product-images.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

/** Shops, products, their images and the shops' categories. */
@Module({
  controllers: [
    ShopsController,
    ProductsController,
    ProductImagesController,
    CategoriesController,
  ],
  providers: [
    ShopsService,
    ProductsService,
    ProductImagesService,
    CategoriesService,
    CategoryProductsService,
  ],
})
export class CatalogModule {}
