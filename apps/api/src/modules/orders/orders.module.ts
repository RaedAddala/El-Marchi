import { Module } from '@nestjs/common';
import { JobsModule } from '../../platform/jobs/jobs.module.js';
import { MailModule } from '../../platform/mail/mail.module.js';
import { CartModule } from '../cart/index.js';
import { CatalogModule } from '../catalog/index.js';
import { IdentityModule } from '../identity/index.js';
import { ShippingModule } from '../shipping/index.js';
import { AddressesController } from './addresses.controller.js';
import { AddressesService } from './addresses.service.js';
import { OrderMailService } from './order-mail.service.js';
import { OrderReader } from './order-reader.js';
import {
  MyOrdersController,
  OrdersController,
  SellerOrdersController,
} from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { PlacementService } from './placement.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [CartModule, CatalogModule, IdentityModule, JobsModule, MailModule, ShippingModule],
  controllers: [
    AddressesController,
    MyOrdersController,
    OrdersController,
    ReportsController,
    SellerOrdersController,
  ],
  providers: [
    AddressesService,
    OrderMailService,
    OrderReader,
    OrdersService,
    PlacementService,
    ReportsService,
  ],
  exports: [AddressesService, OrdersService, PlacementService],
})
export class OrdersModule {}
