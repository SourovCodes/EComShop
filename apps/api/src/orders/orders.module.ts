import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { StorefrontModule } from '../storefront/storefront.module.js';
import { OrderMailService } from './order-mail.service.js';
import {
  AccountOrdersController,
  OrdersAdminController,
  StripeWebhookController,
} from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { PaymentGateway, StripeGateway } from './payment.gateway.js';

/** Checkout and orders: placing, paying with Stripe, and the lists. */
@Module({
  imports: [AccountsModule, StorefrontModule],
  controllers: [
    AccountOrdersController,
    StripeWebhookController,
    OrdersAdminController,
  ],
  providers: [
    OrdersService,
    OrderMailService,
    { provide: PaymentGateway, useClass: StripeGateway },
  ],
})
export class OrdersModule {}
