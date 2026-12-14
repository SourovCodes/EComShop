import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailModule } from '@nestjs/mail';
import { AccountController } from './account.controller.js';
import { AccountMailService } from './account-mail.service.js';
import { AccountsService } from './accounts.service.js';
import { CustomerGuard } from './customer.guard.js';
import { CustomerSessionsService } from './customer-sessions.service.js';
import { mailOptions } from './mail.config.js';
import { OrganizationsAdminController } from './organizations-admin.controller.js';
import { OrganizationsService } from './organizations.service.js';

/**
 * Customers and their organizations: accounts for the shops' storefronts,
 * and the admin's view of a shop's organizations.
 */
@Module({
  imports: [
    MailModule.forRootAsync({
      // Waits for ConfigModule, so .env is loaded before this runs.
      inject: [ConfigService],
      useFactory: mailOptions,
    }),
  ],
  controllers: [AccountController, OrganizationsAdminController],
  providers: [
    AccountsService,
    AccountMailService,
    CustomerGuard,
    CustomerSessionsService,
    OrganizationsService,
  ],
  exports: [
    AccountMailService,
    CustomerGuard,
    CustomerSessionsService,
    OrganizationsService,
  ],
})
export class AccountsModule {}
