import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { KontorCategoriesService } from './kontor-categories.service.js';
import { KontorCategorySendService } from './kontor-category-send.service.js';
import { KontorManufacturersController } from './kontor-manufacturers.controller.js';
import { KontorManufacturersService } from './kontor-manufacturers.service.js';
import { KontorProductSyncService } from './kontor-product-sync.service.js';
import { KontorProductsController } from './kontor-products.controller.js';
import { KontorShopsController } from './kontor-shops.controller.js';
import { KontorShopsService } from './kontor-shops.service.js';
import { KontorClient } from './kontor.client.js';
import { KontorController } from './kontor.controller.js';

/**
 * Kontor, the CRM: reading from its API, its list of shops and syncing
 * shops' categories.
 */
@Module({
  imports: [CatalogModule],
  controllers: [
    KontorProductsController,
    KontorController,
    KontorShopsController,
    KontorManufacturersController,
  ],
  providers: [
    KontorClient,
    KontorCategoriesService,
    KontorCategorySendService,
    KontorShopsService,
    KontorManufacturersService,
    KontorProductSyncService,
  ],
})
export class KontorModule {}
