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
  shopInputSchema,
  shopListQuerySchema,
  type Shop,
  type ShopInputData,
  type ShopListQueryData,
  type ShopPage,
} from '@ecomshop/shared';
import { ShopsService } from './shops.service.js';

const validShop = {
  schema: shopInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

const validListQuery = {
  schema: shopListQuerySchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  /** One page: ?q=&type=&offset=&limit= */
  @Get()
  list(@Query(validListQuery) query: ShopListQueryData): Promise<ShopPage> {
    return this.shops.list(query);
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
