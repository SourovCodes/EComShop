import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Lets Terminus report 'shutting_down' and close the database pool on stop.
  app.enableShutdownHooks();
  // Refuses POST/PUT/PATCH/DELETE sent by another site's pages (403). The
  // admin calls the API through its own /api proxy, so it is same-origin.
  app.enableCsrfProtection();
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();
