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
  shopInputSchema,
  type Shop,
  type ShopInputData,
} from '@ecomshop/shared';
import { parseArchived } from './archived-query.js';
import { ShopsService } from './shops.service.js';

const validShop = {
  schema: shopInputSchema,
  pipes: [new StandardSchemaValidationPipe()],
};

/** Admin only: the global guard requires a signed-in admin. */
@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  /** Active shops; `?archived=true` lists the archived ones instead. */
  @Get()
  list(@Query('archived') archived?: string): Promise<Shop[]> {
    return this.shops.list(parseArchived(archived));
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

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<Shop> {
    return this.shops.archive(id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(@Param('id', ParseUUIDPipe) id: string): Promise<Shop> {
    return this.shops.restore(id);
  }
}
