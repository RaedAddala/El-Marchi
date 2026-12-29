import { Module } from '@nestjs/common';
import { CartModule } from './modules/cart/index.js';
import { CatalogModule } from './modules/catalog/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { OrdersModule } from './modules/orders/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { PrivacyModule } from './modules/privacy/index.js';
import { ShippingModule } from './modules/shipping/index.js';
import { StoreModule } from './modules/store/index.js';
import { PlatformModule } from './platform/platform.module.js';

@Module({
  imports: [
    // First: its rate limit and origin check must run before the session guard of IdentityModule.
    PlatformModule,
    IdentityModule,
    CatalogModule,
    CartModule,
    OrdersModule,
    PaymentsModule,
    PrivacyModule,
    ShippingModule,
    StoreModule,
  ],
})
export class AppModule {}
