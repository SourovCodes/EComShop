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
  productInputSchema,
  productListQuerySchema,
  productLocalCategoriesSchema,
  productTranslationInputSchema,
  translationLocaleSchema,
  type Product,
  type ProductInputData,
  type ProductListQueryData,
  type ProductPage,
  type ProductStats,
  type ProductTranslation,
  type ProductTranslations,
  type TranslationLocale,
} from '@ecomshop/shared';
import { ProductsService } from './products.service.js';
import { TranslationsService } from './translations.service.js';
import { AccessPolicy } from '../auth/access.policy.js';
import type { AdminUser } from '../auth/auth.types.js';

const validProduct = {
  schema: productInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validLocalCategories = {
  schema: productLocalCategoriesSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validTranslation = {
  schema: productTranslationInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validLocale = {
  schema: translationLocaleSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validListQuery = {
  schema: productListQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly translations: TranslationsService,
  ) {}

  /** One page: ?q=&status=&issue=&sort=&dir=&offset=&limit= */
  @Get()
  @Can(AccessPolicy, 'signedIn')
  list(
    @Query(validListQuery) query: ProductListQueryData,
  ): Promise<ProductPage> {
    return this.products.list(query);
  }

  /** Before :id, which would take "stats" for an id. */
  @Get('stats')
  @Can(AccessPolicy, 'signedIn')
  stats(): Promise<ProductStats> {
    return this.products.stats();
  }

  @Get(':id')
  @Can(AccessPolicy, 'signedIn')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<Product> {
    return this.products.get(id);
  }

  @Post()
  @Can(AccessPolicy, 'admin')
  create(@Body(validProduct) body: ProductInputData): Promise<Product> {
    return this.products.create(body);
  }

  @Put(':id')
  @Can(AccessPolicy, 'admin')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validProduct) body: ProductInputData,
  ): Promise<Product> {
    return this.products.update(id, body);
  }

  /**
   * The product's links to categories, as far as the caller may change
   * them: a shop manager only their shops' categories, and a Kontor
   * product's links to Kontor categories never. Other links stay.
   */
  @Put(':id/categories')
  @Can(AccessPolicy, 'signedIn')
  setCategories(
    @CurrentUser() user: AdminUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validLocalCategories) body: { categoryIds: string[] },
  ): Promise<Product> {
    return this.products.setCategoriesWithin(
      id,
      body.categoryIds,
      user.role === 'admin' ? null : user.shopIds,
    );
  }

  /** A Kontor product's links to categories made here (the rest is Kontor's). */
  @Put(':id/local-categories')
  @Can(AccessPolicy, 'admin')
  setLocalCategories(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validLocalCategories) body: { categoryIds: string[] },
  ): Promise<Product> {
    return this.products.setLocalCategories(id, body.categoryIds);
  }

  /** Its texts in French, Italian and English (empty where not translated). */
  @Get(':id/translations')
  @Can(AccessPolicy, 'signedIn')
  getTranslations(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductTranslations> {
    return this.translations.ofProduct(id);
  }

  /**
   * Replaces its texts in one language (fr, it or en). Also for a product
   * from Kontor: Kontor owns only the German texts.
   */
  @Put(':id/translations/:locale')
  @Can(AccessPolicy, 'admin')
  saveTranslation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('locale', validLocale) locale: TranslationLocale,
    @Body(validTranslation) body: ProductTranslation,
  ): Promise<ProductTranslation> {
    return this.translations.saveForProduct(id, locale, body);
  }
}
