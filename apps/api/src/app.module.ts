import { Module } from '@nestjs/common';
import { CatalogModule } from './modules/catalog/index.js';
import { IdentityModule, SessionsService } from './modules/identity/index.js';
import { AuthModule } from './platform/auth/auth.module.js';
import { PlatformModule } from './platform/platform.module.js';

@Module({
  imports: [
    // First, so that its rate limit is the first thing a request meets.
    PlatformModule,
    AuthModule.using({ module: IdentityModule, authenticator: SessionsService }),
    CatalogModule,
  ],
})
export class AppModule {}
