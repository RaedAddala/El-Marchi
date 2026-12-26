import { Module, type ExecutionContext } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { GLOBAL_RATE_LIMIT } from './defaults.js';
import { ProblemFilter } from './problem.filter.js';
import { ResponseContractInterceptor } from './response.js';

/** Where `@Throttle` records the limit a route or a controller sets for itself. */
const OWN_LIMIT = 'THROTTLER:LIMIT';

/**
 * What a request is counted under. The library counts each route apart, which
 * would multiply the limit by the number of routes; here every route of one
 * address shares a count. A route with a limit of its own (`@Throttle`) keeps
 * a count of its own, so that its smaller number is not used up elsewhere.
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

/** What applies to every route: the rate limit, the response contract and the error format. */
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
