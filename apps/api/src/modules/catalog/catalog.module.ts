import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { ImagesService } from './images.service.js';
import { ProductImagesController, ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  controllers: [CategoriesController, ProductsController, ProductImagesController],
  providers: [CategoriesService, ImagesService, ProductsService],
})
export class CatalogModule {}
