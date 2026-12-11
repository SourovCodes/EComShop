import { Module } from '@nestjs/common';
import { KontorCategoriesService } from './kontor-categories.service.js';
import { KontorManufacturersController } from './kontor-manufacturers.controller.js';
import { KontorManufacturersService } from './kontor-manufacturers.service.js';
import { KontorShopsController } from './kontor-shops.controller.js';
import { KontorShopsService } from './kontor-shops.service.js';
import { KontorClient } from './kontor.client.js';
import { KontorController } from './kontor.controller.js';

/**
 * Kontor, the CRM: reading from its API, its list of shops and syncing
 * shops' categories.
 */
@Module({
  controllers: [
    KontorController,
    KontorShopsController,
    KontorManufacturersController,
  ],
  providers: [
    KontorClient,
    KontorCategoriesService,
    KontorShopsService,
    KontorManufacturersService,
  ],
})
export class KontorModule {}
