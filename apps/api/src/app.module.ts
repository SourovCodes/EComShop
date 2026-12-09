import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { connectionConfig } from './db/connection.js';
import { HealthModule } from './health/health.module.js';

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
    AuthModule,
    CatalogModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
