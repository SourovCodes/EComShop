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
  storefrontLanguageQuerySchema,
  storefrontProductsQuerySchema,
  type StorefrontCategory,
  type StorefrontLanguageQueryData,
  type StorefrontManufacturer,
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

const validLanguageQuery = {
  schema: storefrontLanguageQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/**
 * The public catalog, read by the storefront: no sign-in, reading only.
 * Everything here is what any visitor of the shop may see.
 */
@Public()
@Controller('storefront/shops')
export class StorefrontController {
  constructor(private readonly storefront: StorefrontService) {}

  /** The shop a storefront app is for, by its key in code. */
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

  /** ?lang= for names in that language, where translated. */
  @Get(':shopId/categories')
  categories(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Query(validLanguageQuery) query: StorefrontLanguageQueryData,
  ): Promise<StorefrontCategory[]> {
    return this.storefront.categories(shopId, query.lang);
  }

  /** The shop's brands: manufacturers with active products, by name. */
  @Get(':shopId/manufacturers')
  manufacturers(
    @Param('shopId', ParseUUIDPipe) shopId: string,
  ): Promise<StorefrontManufacturer[]> {
    return this.storefront.manufacturers(shopId);
  }

  /** One page: ?lang=&q=&category=&manufacturer=&sort=&offset=&limit= */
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
    @Query(validLanguageQuery) query: StorefrontLanguageQueryData,
  ): Promise<StorefrontProduct> {
    return this.storefront.product(shopId, sku, query.lang);
  }
}
