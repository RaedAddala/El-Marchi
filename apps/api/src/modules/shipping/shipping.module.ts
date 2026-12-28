import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { PlacesService } from './places.service.js';
import { PlacesController, ShippingController } from './shipping.controller.js';
import { ShippingService } from './shipping.service.js';

@Module({
  imports: [CatalogModule],
  controllers: [PlacesController, ShippingController],
  providers: [PlacesService, ShippingService],
  exports: [PlacesService, ShippingService],
})
export class ShippingModule {}
