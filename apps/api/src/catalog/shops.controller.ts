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
  shopInputSchema,
  type Shop,
  type ShopInputData,
} from '@ecomshop/shared';
import { ShopsService } from './shops.service.js';

const validShop = {
  schema: shopInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  @Get()
  list(): Promise<Shop[]> {
    return this.shops.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<Shop> {
    return this.shops.get(id);
  }

  @Post()
  create(@Body(validShop) body: ShopInputData): Promise<Shop> {
    return this.shops.create(body);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(validShop) body: ShopInputData,
  ): Promise<Shop> {
    return this.shops.update(id, body);
  }
}
