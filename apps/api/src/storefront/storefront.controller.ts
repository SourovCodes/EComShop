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
  storefrontProductsQuerySchema,
  type StorefrontCategory,
  type StorefrontProduct,
  type StorefrontProductPage,
  type StorefrontProductsQueryData,
  type StorefrontShop,
} from '@ecomshop/shared';
import { StorefrontService } from './storefront.service.js';

const validProductsQuery = {
  schema: storefrontProductsQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/**
 * The public catalog, read by the shops' storefront apps: no sign-in,
 * reading only. Everything here is what any visitor of the shop may see.
 */
@Public()
@Controller('storefront/shops')
export class StorefrontController {
  constructor(private readonly storefront: StorefrontService) {}

  /** The shop a storefront app is for, by its short name. */
  @Get('by-key/:key')
  shopByKey(@Param('key') key: string): Promise<StorefrontShop> {
    return this.storefront.shopByKey(key);
  }

  @Get(':shopId')
  shop(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<StorefrontShop> {
    return this.storefront.shop(shopId);
  }

  @Get(':shopId/categories')
  categories(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<StorefrontCategory[]> {
    return this.storefront.categories(shopId);
  }

  /** One page: ?q=&category=&manufacturer=&inStock=&sort=&offset=&limit= */
  @Get(':shopId/products')
  products(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Query(validProductsQuery) query: StorefrontProductsQueryData,
  ): Promise<StorefrontProductPage> {
    return this.storefront.products(shopId, query);
  }

  @Get(':shopId/products/:sku')
  product(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('sku') sku: string,
  ): Promise<StorefrontProduct> {
    return this.storefront.product(shopId, sku);
  }
}
