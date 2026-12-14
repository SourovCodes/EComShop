import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { StorageModule } from '@nestjs/storage';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AccountsModule } from './accounts/accounts.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { connectionConfig } from './db/connection.js';
import { HealthModule } from './health/health.module.js';
import { MediaController } from './media/media.controller.js';
import { storageOptions } from './media/storage.config.js';
import { KontorModule } from './kontor/kontor.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { StorefrontModule } from './storefront/storefront.module.js';

@Module({
  imports: [
    // Loads apps/api/.env (if there is one) into process.env; in Docker
    // the variables come from docker-compose.yml instead.
    ConfigModule.forRoot({ isGlobal: true }),
    DrizzleModule.forRootAsync({
      // Waits for ConfigModule, so .env is loaded before this runs.
      inject: [ConfigService],
      useFactory: () => ({ drizzle, connection: connectionConfig() }),
    }),
    // Uploaded files (product images): R2, or a local folder in development.
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: storageOptions,
    }),
    AuthModule,
    CatalogModule,
    KontorModule,
    StorefrontModule,
    AccountsModule,
    OrdersModule,
    HealthModule,
  ],
  controllers: [MediaController],
})
export class AppModule {}
