import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  shopInputSchema,
  shopListQuerySchema,
  type Shop,
  type ShopInputData,
  type ShopListQueryData,
  type ShopPage,
} from '@ecomshop/shared';
import { ShopsService } from './shops.service.js';
import { AccessPolicy, shopParam } from '../auth/access.policy.js';
import type { AdminUser } from '../auth/auth.types.js';

const validShop = {
  schema: shopInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validListQuery = {
  schema: shopListQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/**
 * Shops. Admins see and change every shop; a shop manager sees only their
 * shops and changes their settings, but not their Kontor shop (Send to
 * Kontor would then write to another Kontor shop).
 */
@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  /** One page: ?q=&type=&offset=&limit= */
  @Get()
  @Can(AccessPolicy, 'signedIn')
  list(
    @CurrentUser() user: AdminUser,
    @Query(validListQuery) query: ShopListQueryData,
  ): Promise<ShopPage> {
    return this.shops.list(query, user.role === 'admin' ? null : user.shopIds);
  }

  @Get(':id')
  @Can(AccessPolicy, 'shop', shopParam('id'))
  get(@Param('id', ParseUUIDPipe) id: string): Promise<Shop> {
    return this.shops.get(id);
  }

  @Post()
  @Can(AccessPolicy, 'admin')
  create(@Body(validShop) body: ShopInputData): Promise<Shop> {
    return this.shops.create(body);
  }

  @Put(':id')
  @Can(AccessPolicy, 'shop', shopParam('id'))
  update(
    @CurrentUser() user: AdminUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validShop) body: ShopInputData,
  ): Promise<Shop> {
    return this.shops.update(id, body, {
      kontorShopLocked: user.role !== 'admin',
    });
  }
}
