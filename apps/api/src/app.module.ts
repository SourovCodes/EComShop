import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { StorageModule } from '@nestjs/storage';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { connectionConfig } from './db/connection.js';
import { HealthModule } from './health/health.module.js';
import { MediaController } from './media/media.controller.js';
import { R2CopyService } from './media/r2-copy.service.js';
import { storageOptions } from './media/storage.config.js';
import { KontorModule } from './kontor/kontor.module.js';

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
    // Uploaded files (product and category images): a folder on the server.
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: storageOptions,
    }),
    AuthModule,
    CatalogModule,
    KontorModule,
    HealthModule,
  ],
  controllers: [MediaController],
  providers: [R2CopyService],
})
export class AppModule {}
