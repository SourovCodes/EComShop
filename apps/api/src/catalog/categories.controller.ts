import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseFilePipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StandardSchemaValidationPipe,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  categoryInputSchema,
  categoryOrderSchema,
  categoryTreeSchema,
  categoryProductsQuerySchema,
  categoryTranslationInputSchema,
  translationLocaleSchema,
  type Category,
  type CategoryProductPage,
  type CategoryProductsQuery,
  type CategoryInputData,
  type CategoryOrderInput,
  type CategoryTreeInput,
  type CategoryTranslation,
  type CategoryTranslations,
  type TranslationLocale,
} from '@ecomshop/shared';
import { CategoriesService } from './categories.service.js';
import { CategoryProductsService } from './category-products.service.js';
import { TranslationsService } from './translations.service.js';
import { AccessPolicy, shopParam } from '../auth/access.policy.js';

const pipes = [new StandardSchemaValidationPipe()];

/** A shop's category tree. Admin only: the global guard. */
@Controller('shops/:shopId/categories')
@Can(AccessPolicy, 'shop', shopParam('shopId'))
export class CategoriesController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly products: CategoryProductsService,
    private readonly translations: TranslationsService,
  ) {}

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

  /** The whole tree: every category's parent and place (see the schema). */
  @Put('tree')
  arrange(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body({ schema: categoryTreeSchema, pipes }) body: CategoryTreeInput,
  ): Promise<Category[]> {
    return this.categories.arrange(shopId, body);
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

  /**
   * Sets or replaces its picture: multipart/form-data with one `file`
   * (JPEG, PNG, WebP or SVG, up to 20 MB, as for product images).
   */
  @Put(':id/image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1, fields: 0 },
    }),
  )
  setImage(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile(new ParseFilePipe()) file: { buffer: Buffer },
  ): Promise<Category> {
    return this.categories.setImage(shopId, id, file.buffer);
  }

  @Delete(':id/image')
  @HttpCode(204)
  removeImage(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.categories.removeImage(shopId, id);
  }

  /** Its name in French, Italian and English (empty where not translated). */
  @Get(':id/translations')
  getTranslations(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CategoryTranslations> {
    return this.translations.ofCategory(shopId, id);
  }

  /** Sets its name in one language (fr, it or en); empty for none. */
  @Put(':id/translations/:locale')
  saveTranslation(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('locale', { schema: translationLocaleSchema, pipes })
    locale: TranslationLocale,
    @Body({ schema: categoryTranslationInputSchema, pipes })
    body: CategoryTranslation,
  ): Promise<CategoryTranslation> {
    return this.translations.saveForCategory(shopId, id, locale, body);
  }

  /** Its products, by the title its shop shows: `?offset=&limit=`. */
  @Get(':id/products')
  listProducts(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query({ schema: categoryProductsQuerySchema, pipes })
    query: CategoryProductsQuery,
  ): Promise<CategoryProductPage> {
    return this.products.list(shopId, id, query);
  }

  /** Puts a product in it (204, also if it already is). */
  @Put(':id/products/:productId')
  @HttpCode(204)
  addProduct(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<void> {
    return this.products.add(shopId, id, productId);
  }

  /** Takes a product out of it (204, also if it wasn't in). */
  @Delete(':id/products/:productId')
  @HttpCode(204)
  removeProduct(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<void> {
    return this.products.remove(shopId, id, productId);
  }

  /** 409 while it has subcategories or products (deletes its picture too). */
  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.categories.remove(shopId, id);
  }
}
