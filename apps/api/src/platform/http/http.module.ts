import { Module, type ExecutionContext } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CsrfGuard } from '../auth/csrf.guard.js';
import { ProblemFilter } from './problem.filter.js';
import { ResponseContractInterceptor } from './response.js';

const OWN_LIMIT = 'THROTTLER:LIMIT';

/** One count per address for all routes; the library would count each route apart. */
function rateLimitKey(context: ExecutionContext, address: string, limitName: string): string {
  const handler = context.getHandler();
  const controller = context.getClass();
  const hasOwnLimit = [handler, controller].some(
    (target) => Reflect.getMetadata(OWN_LIMIT + limitName, target) !== undefined,
  );
  return hasOwnLimit
    ? `${limitName}:${controller.name}.${handler.name}:${address}`
    : `${limitName}:${address}`;
}

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 300 }],
      generateKey: rateLimitKey,
    }),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseContractInterceptor },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
export class HttpModule {}
