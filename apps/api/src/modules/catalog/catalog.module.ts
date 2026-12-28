import { Module } from '@nestjs/common';
import { CacheModule } from '../../platform/cache/cache.module.js';
import { StorageModule } from '../../platform/storage/storage.module.js';
import { IdentityModule } from '../identity/index.js';
import { CatalogCache } from './catalog.cache.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { ImagesService } from './images.service.js';
import { ProductImagesController, ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { MyShopController, SellersController } from './sellers.controller.js';
import { SellersService } from './sellers.service.js';
import { SuggestionsController } from './suggestions.controller.js';

@Module({
  imports: [CacheModule, IdentityModule, StorageModule],
  controllers: [
    CategoriesController,
    ProductsController,
    ProductImagesController,
    SellersController,
    MyShopController,
    SuggestionsController,
  ],
  providers: [CatalogCache, CategoriesService, ImagesService, ProductsService, SellersService],
  exports: [ProductsService, SellersService],
})
export class CatalogModule {}
