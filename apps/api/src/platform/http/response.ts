import {
  applyDecorators,
  HttpCode,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { map, type Observable } from 'rxjs';
import * as z from 'zod';
import { applyPublicCache } from './caching.js';
import { describeRoute, routeContractOf, type Awaitable, type RouteDecorator } from './contract.js';
import { versionTag } from './preconditions.js';

export function Returns<Schema extends z.core.$ZodType>(
  schema: Schema,
  status = 200,
): RouteDecorator<(...parameters: never[]) => Awaitable<z.input<Schema>>> {
  return applyDecorators(describeRoute({ response: { schema } }), HttpCode(status));
}

export function Creates<Schema extends z.core.$ZodType<{ id: string }>>(
  schema: Schema,
): RouteDecorator<(...parameters: never[]) => Awaitable<z.input<Schema>>> {
  return applyDecorators(describeRoute({ response: { schema, location: true } }), HttpCode(201));
}

export function ReturnsNothing(): MethodDecorator {
  return applyDecorators(describeRoute({ response: {} }), HttpCode(204));
}

@Injectable()
export class ResponseContractInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler();
    const { response: declared, cache, varies, versioned } = routeContractOf(handler);
    if (!declared) return next.handle();

    return next.handle().pipe(
      map((value: unknown) => {
        if (!declared.schema) return undefined;

        const result = z.safeParse(declared.schema, value);
        if (!result.success) {
          const fields = result.error.issues.map(({ path, code }) => `${path.join('.')}: ${code}`);
          const name = `${context.getClass().name}.${handler.name}`;
          throw new Error(
            `${name} returned what its contract does not allow: ${fields.join('; ')}`,
          );
        }

        const http = context.switchToHttp();
        const response = http.getResponse<Response>();
        if (declared.location) {
          const collection = http.getRequest<Request>().path.replace(/\/$/, '');
          response.location(`${collection}/${(result.data as { id: string }).id}`);
        }
        if (cache) applyPublicCache(response, cache, varies, result.data);
        if (versioned) {
          response.setHeader('ETag', versionTag((result.data as { version: number }).version));
        }
        return result.data;
      }),
    );
  }
}
