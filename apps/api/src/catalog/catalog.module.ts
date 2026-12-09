import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

/** Shops and products, managed in the admin panel. */
@Module({
  controllers: [ShopsController, ProductsController],
  providers: [ShopsService, ProductsService],
})
export class CatalogModule {}
