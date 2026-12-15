import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  storefrontLangQuerySchema,
  storefrontProductQuerySchema,
  type StorefrontLangQueryData,
  type StorefrontProduct,
  type StorefrontProductPage,
  type StorefrontProductQueryData,
  type StorefrontShop,
} from '@ecomshop/shared';
import { StorefrontService } from './storefront.service.js';

const validQuery = {
  schema: storefrontProductQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validLang = {
  schema: storefrontLangQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Public and read-only: what the shops' storefront apps show. */
@Public()
@Controller('storefront/shops/:shopId')
export class StorefrontController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get()
  shop(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<StorefrontShop> {
    return this.storefront.shop(shopId);
  }

  /** The shop's active products by title: ?lang=&offset=&limit= */
  @Get('products')
  products(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Query(validQuery) query: StorefrontProductQueryData,
  ): Promise<StorefrontProductPage> {
    return this.storefront.products(shopId, query);
  }

  /** One product, its texts in `?lang=` (German where not translated). */
  @Get('products/:id')
  product(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(validLang) query: StorefrontLangQueryData,
  ): Promise<StorefrontProduct> {
    return this.storefront.product(shopId, id, query.lang);
  }
}
