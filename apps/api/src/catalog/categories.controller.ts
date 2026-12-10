import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import {
  categoryInputSchema,
  categoryOrderSchema,
  type Category,
  type CategoryInputData,
  type CategoryOrderInput,
} from '@ecomshop/shared';
import { CategoriesService } from './categories.service.js';

const pipes = [new StandardSchemaValidationPipe()];

/** A shop's category tree. Admin only: the global guard. */
@Controller('shops/:shopId/categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /** Every category of the shop, flat: by parent, then position. */
  @Get()
  list(@Param('shopId', ParseUUIDPipe) shopId: string): Promise<Category[]> {
    return this.categories.list(shopId);
  }

  @Post()
  create(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({ schema: categoryInputSchema, pipes }) body: CategoryInputData,
  ): Promise<Category> {
    return this.categories.create(shopId, body);
  }

  /** `{ parentId, ids }`: every category under that parent, in order. */
  @Put('order')
  reorder(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({ schema: categoryOrderSchema, pipes }) body: CategoryOrderInput,
  ): Promise<Category[]> {
    return this.categories.reorder(shopId, body);
  }

  @Get(':id')
  get(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Category> {
    return this.categories.get(shopId, id);
  }

  @Put(':id')
  update(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: categoryInputSchema, pipes }) body: CategoryInputData,
  ): Promise<Category> {
    return this.categories.update(shopId, id, body);
  }

  /** 409 while it has subcategories or products. */
  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.categories.remove(shopId, id);
  }
}
