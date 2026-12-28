import {
  categorySchema,
  categoryTreeSchema,
  createCategorySchema,
  orderCategoriesSchema,
  updateCategorySchema,
  type Category,
  type CategoryTree,
  type CreateCategory,
  type OrderCategories,
  type UpdateCategory,
} from '@el-marchi/contracts';
import { Controller, Get, Post } from '@nestjs/common';
import { Public, Require } from '../../platform/auth/access.js';
import { PublicCache } from '../../platform/http/caching.js';
import { resource } from '../../platform/http/resource.js';
import { Returns, ReturnsNothing } from '../../platform/http/response.js';
import { ValidBody } from '../../platform/http/validation.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { CategoriesService } from './categories.service.js';

const categories = resource({ path: 'categories', schema: categorySchema });

@Controller(categories.path)
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Public()
  @PublicCache({ maxAge: 60, staleFor: 300 })
  @Returns(categoryTreeSchema)
  tree(@RequestLocale() locale: string): Promise<CategoryTree> {
    return this.categories.tree(locale);
  }

  @categories.Create({ body: createCategorySchema })
  @Require('create', 'Category')
  create(body: CreateCategory): Promise<Category> {
    return this.categories.create(body);
  }

  @Post('order')
  @Require('update', 'Category')
  @ReturnsNothing()
  async order(@ValidBody(orderCategoriesSchema) body: OrderCategories): Promise<void> {
    await this.categories.order(body);
  }

  @categories.Read({ versioned: true })
  @Require('read', 'Category')
  read(id: string): Promise<Category> {
    return this.categories.read(id);
  }

  @categories.Update({ body: updateCategorySchema, versioned: true })
  @Require('update', 'Category')
  update(id: string, body: UpdateCategory, version: number): Promise<Category> {
    return this.categories.update(id, body, version);
  }

  @categories.Delete({ versioned: true })
  @Require('delete', 'Category')
  async remove(id: string, version: number): Promise<void> {
    await this.categories.delete(id, version);
  }
}
