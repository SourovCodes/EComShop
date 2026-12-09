import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  productInputSchema,
  type Product,
  type ProductInputData,
} from '@ecomshop/shared';
import { ProductsService } from './products.service.js';

const validProduct = {
  schema: productInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(): Promise<Product[]> {
    return this.products.list();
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
}
