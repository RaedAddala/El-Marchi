import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { StoreController } from './store.controller.js';

@Module({ imports: [IdentityModule], controllers: [StoreController] })
export class StoreModule {}
