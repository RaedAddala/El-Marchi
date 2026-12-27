import { Module, type ExecutionContext } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { GLOBAL_RATE_LIMIT } from './defaults.js';
import { ProblemFilter } from './problem.filter.js';
import { ResponseContractInterceptor } from './response.js';

const OWN_LIMIT = 'THROTTLER:LIMIT';

/**
 * The library counts each route apart. Here all share one count per address, except those with
 * a `@Throttle` of their own.
 */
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
    ThrottlerModule.forRoot({ throttlers: [GLOBAL_RATE_LIMIT], generateKey: rateLimitKey }),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseContractInterceptor },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
export class HttpModule {}
