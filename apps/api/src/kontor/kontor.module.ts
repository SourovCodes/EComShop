import { Module } from '@nestjs/common';
import { KontorCategoriesService } from './kontor-categories.service.js';
import { KontorClient } from './kontor.client.js';
import { KontorController } from './kontor.controller.js';

/** Kontor, the CRM: reading from its API and syncing shops' categories. */
@Module({
  controllers: [KontorController],
  providers: [KontorClient, KontorCategoriesService],
})
export class KontorModule {}
