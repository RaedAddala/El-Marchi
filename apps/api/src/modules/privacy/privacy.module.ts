import { Module } from '@nestjs/common';
import { CartModule } from '../cart/index.js';
import { IdentityModule } from '../identity/index.js';
import { OrdersModule } from '../orders/index.js';
import { PrivacyController } from './privacy.controller.js';

@Module({ imports: [CartModule, IdentityModule, OrdersModule], controllers: [PrivacyController] })
export class PrivacyModule {}
