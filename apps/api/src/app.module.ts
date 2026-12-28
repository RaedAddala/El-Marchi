import { Module } from '@nestjs/common';
import { CartModule } from './modules/cart/index.js';
import { CatalogModule } from './modules/catalog/index.js';
import { IdentityModule, SessionsService } from './modules/identity/index.js';
import { OrdersModule } from './modules/orders/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { PrivacyModule } from './modules/privacy/index.js';
import { ShippingModule } from './modules/shipping/index.js';
import { StoreModule } from './modules/store/index.js';
import { AuthModule } from './platform/auth/auth.module.js';
import { PlatformModule } from './platform/platform.module.js';

@Module({
  imports: [
    // First, so that its rate limit is the first thing a request meets.
    PlatformModule,
    AuthModule.using({ module: IdentityModule, authenticator: SessionsService }),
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
