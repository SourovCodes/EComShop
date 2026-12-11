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
import {
  productInputSchema,
  productListQuerySchema,
  productLocalCategoriesSchema,
  type Product,
  type ProductInputData,
  type ProductListQueryData,
  type ProductPage,
  type ProductStats,
} from '@ecomshop/shared';
import { ProductsService } from './products.service.js';

const validProduct = {
  schema: productInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validLocalCategories = {
  schema: productLocalCategoriesSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validListQuery = {
  schema: productListQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  /** One page: ?q=&status=&issue=&sort=&dir=&offset=&limit= */
  @Get()
  list(
    @Query(validListQuery) query: ProductListQueryData,
  ): Promise<ProductPage> {
    return this.products.list(query);
  }

  /** Before :id, which would take "stats" for an id. */
  @Get('stats')
  stats(): Promise<ProductStats> {
    return this.products.stats();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<Product> {
    return this.products.get(id);
  }

  @Post()
  create(@Body(validProduct) body: ProductInputData): Promise<Product> {
    return this.products.create(body);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validProduct) body: ProductInputData,
  ): Promise<Product> {
    return this.products.update(id, body);
  }

  /** A Kontor product's links to categories made here (the rest is Kontor's). */
  @Put(':id/local-categories')
  setLocalCategories(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validLocalCategories) body: { categoryIds: string[] },
  ): Promise<Product> {
    return this.products.setLocalCategories(id, body.categoryIds);
  }
}
