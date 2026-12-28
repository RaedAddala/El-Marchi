import { Module } from '@nestjs/common';
import { CartModule } from '../cart/index.js';
import { IdentityModule } from '../identity/index.js';
import { OrdersModule } from '../orders/index.js';
import { PrivacyController } from './privacy.controller.js';

/** Of its own, because it reads from every module that knows something of a person. */
@Module({ imports: [CartModule, IdentityModule, OrdersModule], controllers: [PrivacyController] })
export class PrivacyModule {}
