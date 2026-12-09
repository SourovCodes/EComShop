import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  productInputSchema,
  type Product,
  type ProductInputData,
} from '@ecomshop/shared';
import { parseArchived } from './archived-query.js';
import { ProductsService } from './products.service.js';

const validProduct = {
  schema: productInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  /** Active products with their shop ids; `?archived=true` lists archived ones. */
  @Get()
  list(@Query('archived') archived?: string): Promise<Product[]> {
    return this.products.list(parseArchived(archived));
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

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<Product> {
    return this.products.archive(id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(@Param('id', ParseUUIDPipe) id: string): Promise<Product> {
    return this.products.restore(id);
  }
}
