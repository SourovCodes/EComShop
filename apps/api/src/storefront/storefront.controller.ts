import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Param,
  ParseUUIDPipe,
  Query,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import {
  cartInputSchema,
  storefrontProductsQuerySchema,
  type CartInputData,
  type StorefrontCart,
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

const validCart = {
  schema: cartInputSchema,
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

  /**
   * What a cart (SKUs and quantities, kept in the visitor's browser) is
   * right now: prices, what can't be ordered, shipping, total. A POST only
   * for its body: it changes nothing.
   */
  @Post(':shopId/cart')
  @HttpCode(200)
  cart(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body(validCart) body: CartInputData,
  ): Promise<StorefrontCart> {
    return this.storefront.cart(shopId, body);
  }

  @Get(':shopId/products/:sku')
  product(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('sku') sku: string,
  ): Promise<StorefrontProduct> {
    return this.storefront.product(shopId, sku);
  }
}
