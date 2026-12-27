import {
  createProductSchema,
  listManagedProductsQuerySchema,
  listProductsQuerySchema,
  managedProductSchema,
  orderImagesSchema,
  pageQuerySchema,
  pageSchema,
  productDetailSchema,
  productImageSchema,
  productSchema,
  productSummarySchema,
  relatedProductsSchema,
  slugSchema,
  updateProductSchema,
  type CreateProduct,
  type ListManagedProductsQuery,
  type ListProductsQuery,
  type ManagedProduct,
  type OrderImages,
  type Page,
  type PageQuery,
  type Product,
  type ProductDetail,
  type ProductImage,
  type ProductSummary,
  type RelatedProducts,
  type UpdateProduct,
} from '@el-marchi/contracts';
import { Controller, Get, Post } from '@nestjs/common';
import * as z from 'zod/mini';
import { Public, Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { PublicCache } from '../../platform/http/caching.js';
import { resource } from '../../platform/http/resource.js';
import { Creates, Returns } from '../../platform/http/response.js';
import { UploadedImage } from '../../platform/http/upload.js';
import { IdParam, SlugParam, ValidQuery } from '../../platform/http/validation.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { ImagesService } from './images.service.js';
import { ProductsService } from './products.service.js';

const products = resource({ path: 'products', schema: productSchema });

/** Short, because a price or the last one in stock may change at any time. */
const OF_ONE = { maxAge: 30 };
const OF_MANY = { maxAge: 30, staleFor: 300 };

@Controller(products.path)
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly images: ImagesService,
  ) {}

  @products.List({
    query: listProductsQuerySchema,
    item: productSummarySchema,
  })
  @Public()
  @PublicCache(OF_MANY)
  list(query: ListProductsQuery, @RequestLocale() locale: string): Promise<Page<ProductSummary>> {
    return this.products.list(query, locale);
  }

  @Get('by-slug/:slug')
  @Public()
  @PublicCache(OF_ONE)
  @Returns(productDetailSchema)
  readBySlug(@SlugParam() slug: string, @RequestLocale() locale: string): Promise<ProductDetail> {
    return this.products.readBySlug(slug, locale);
  }

  @Get(':id/related')
  @Public()
  @PublicCache(OF_MANY)
  @Returns(relatedProductsSchema)
  related(@IdParam() id: string, @RequestLocale() locale: string): Promise<RelatedProducts> {
    return this.products.related(id, locale);
  }

  /** For the site map. */
  @Get('slugs')
  @Public()
  @PublicCache({ maxAge: 3600 })
  @Returns(pageSchema(slugSchema))
  slugs(
    @ValidQuery(z.pick(pageQuerySchema, { page: true })) { page }: Pick<PageQuery, 'page'>,
  ): Promise<Page<string>> {
    return this.products.slugs(page);
  }

  @Get('managed')
  @Require('read', 'Product')
  @Returns(pageSchema(managedProductSchema))
  listManaged(
    @ValidQuery(listManagedProductsQuerySchema) query: ListManagedProductsQuery,
    @CurrentUser() user: CurrentUser,
  ): Promise<Page<ManagedProduct>> {
    return this.products.listManaged(query, user);
  }

  @products.Create({ body: createProductSchema })
  @Require('create', 'Product')
  create(body: CreateProduct, @CurrentUser() user: CurrentUser): Promise<Product> {
    return this.products.create(body, user);
  }

  @products.Read({ versioned: true })
  @Require('read', 'Product')
  read(id: string, @CurrentUser() user: CurrentUser): Promise<Product> {
    return this.products.read(id, user);
  }

  @products.Update({ body: updateProductSchema, versioned: true })
  @Require('update', 'Product')
  update(
    id: string,
    body: UpdateProduct,
    version: number,
    @CurrentUser() user: CurrentUser,
  ): Promise<Product> {
    return this.products.update(id, body, version, user);
  }

  @products.Action('publish')
  @Require('update', 'Product')
  publish(id: string, @CurrentUser() user: CurrentUser): Promise<Product> {
    return this.products.act(id, 'publish', user);
  }

  @products.Action('unpublish')
  @Require('update', 'Product')
  unpublish(id: string, @CurrentUser() user: CurrentUser): Promise<Product> {
    return this.products.act(id, 'unpublish', user);
  }

  @products.Action('archive')
  @Require('update', 'Product')
  archive(id: string, @CurrentUser() user: CurrentUser): Promise<Product> {
    return this.products.act(id, 'archive', user);
  }

  @products.Action('restore')
  @Require('update', 'Product')
  restore(id: string, @CurrentUser() user: CurrentUser): Promise<Product> {
    return this.products.act(id, 'restore', user);
  }

  @products.Action('order-images', {
    body: orderImagesSchema,
  })
  @Require('update', 'Product')
  async orderImages(
    id: string,
    { imageIds }: OrderImages,
    @CurrentUser() user: CurrentUser,
  ): Promise<Product> {
    await this.images.order(id, imageIds, user);
    return this.products.read(id, user);
  }
}

const images = resource({
  path: 'products/:productId/images',
  schema: productImageSchema,
  parentId: 'productId',
});

@Controller(images.path)
export class ProductImagesController {
  constructor(private readonly images: ImagesService) {}

  @Post()
  @Require('update', 'Product')
  @Creates(productImageSchema)
  create(
    @IdParam('productId') productId: string,
    @UploadedImage() bytes: Uint8Array,
    @CurrentUser() user: CurrentUser,
  ): Promise<ProductImage> {
    return this.images.add(productId, bytes, user);
  }

  @images.Delete()
  @Require('update', 'Product')
  async remove(productId: string, id: string, @CurrentUser() user: CurrentUser): Promise<void> {
    await this.images.remove(productId, id, user);
  }
}
