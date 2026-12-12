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

  /** The shop on a domain, e.g. the request's Host. */
  @Get('by-domain/:domain')
  shopByDomain(@Param('domain') domain: string): Promise<StorefrontShop> {
    return this.storefront.shopByDomain(domain);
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

  /** One page: ?lang=&q=&category=&sort=&offset=&limit= */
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
