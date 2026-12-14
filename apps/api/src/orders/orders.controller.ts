import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StandardSchemaValidationPipe,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  orderInputSchema,
  orderListQuerySchema,
  orderStatusSchema,
  type Order,
  type OrderCheckout,
  type OrderInputData,
  type OrderListItem,
  type OrderListQueryData,
  type OrderPage,
  type OrderStatusData,
} from '@ecomshop/shared';
import { Account, type AccountContext } from '../accounts/account-context.js';
import { CustomerGuard } from '../accounts/customer.guard.js';
import { AccessPolicy, shopParam } from '../auth/access.policy.js';
import { OrdersService } from './orders.service.js';

const pipes = [new StandardSchemaValidationPipe()];
const uuid = new ParseUUIDPipe();

/**
 * A signed-in customer's orders, called by their shop's storefront app
 * (`@Public()` only for the admin's guard; CustomerGuard needs a session).
 */
@Public()
@UseGuards(CustomerGuard)
@Controller('storefront/shops/:shopId/account/orders')
export class AccountOrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Their own orders, or the organization's with viewOrganizationOrders. */
  @Get()
  list(@Account() account: AccountContext): Promise<OrderListItem[]> {
    return this.orders.listFor(account);
  }

  /** Places an order and answers where to pay it. */
  @Post()
  place(
    @Account() account: AccountContext,
    @Body({ schema: orderInputSchema, pipes }) body: OrderInputData,
  ): Promise<OrderCheckout> {
    return this.orders.place(account, body);
  }

  @Get(':id')
  get(
    @Account() account: AccountContext,
    @Param('id', uuid) id: string,
  ): Promise<Order> {
    return this.orders.getFor(account, id);
  }
}

/**
 * Where Stripe reports payments, one address per shop (each has its own
 * Stripe account and signing secret). Public; trusted only by signature.
 */
@Public()
@Controller('storefront/shops/:shopId/stripe/webhook')
export class StripeWebhookController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Param('shopId', uuid) shopId: string,
    @Headers('stripe-signature') signature: string | undefined,
    @Req() request: RawBodyRequest<unknown>,
  ): Promise<{ received: true }> {
    if (!signature || !request.rawBody) {
      throw new BadRequestException('Not a valid Stripe signature');
    }
    await this.orders.paymentEvent(shopId, request.rawBody, signature);
    return { received: true };
  }
}

/** A shop's orders in the admin, for admins and that shop's managers. */
@Controller('shops/:shopId/orders')
export class OrdersAdminController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  list(
    @Param('shopId', uuid) shopId: string,
    @Query({ schema: orderListQuerySchema, pipes }) query: OrderListQueryData,
  ): Promise<OrderPage> {
    return this.orders.list(shopId, query);
  }

  @Get(':id')
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  get(
    @Param('shopId', uuid) shopId: string,
    @Param('id', uuid) id: string,
  ): Promise<Order> {
    return this.orders.get(shopId, id);
  }

  @Put(':id/status')
  @Can(AccessPolicy, 'shop', shopParam('shopId'))
  setStatus(
    @Param('shopId', uuid) shopId: string,
    @Param('id', uuid) id: string,
    @Body({ schema: orderStatusSchema, pipes }) body: OrderStatusData,
  ): Promise<Order> {
    return this.orders.setStatus(shopId, id, body.status);
  }
}
