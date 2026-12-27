import { Module, type DynamicModule, type Type } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { CsrfGuard } from './csrf.guard.js';
import { SessionAuthenticator } from './session.authenticator.js';
import { SessionGuard } from './session.guard.js';

interface AuthOptions {
  readonly module: Type<unknown>;
  readonly authenticator: Type<SessionAuthenticator>;
}

/**
 * Import it after the platform, whose rate limit comes first: a request over the limit costs no
 * query.
 */
@Module({})
export class AuthModule {
  static using(options: AuthOptions): DynamicModule {
    return {
      module: AuthModule,
      imports: [options.module],
      providers: [
        { provide: SessionAuthenticator, useExisting: options.authenticator },
        // In this order: first where the request comes from, then who makes it.
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_GUARD, useClass: SessionGuard },
      ],
    };
  }
}
