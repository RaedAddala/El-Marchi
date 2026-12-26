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
import type * as z from 'zod';
import { applyPublicCache } from './caching.js';
import { describeRoute, routeContractOf, type Awaitable, type RouteDecorator } from './contract.js';
import { versionTag } from './preconditions.js';

/**
 * Declares the contract a handler answers with. The value the handler returns
 * is passed through the contract, so a field the contract does not list is
 * never sent, and the same contract describes the response in the API
 * description. The contract needs a name: `.meta({ id: 'Product' })`.
 *
 * A handler that returns less than the contract asks for, or a field of
 * another type, does not compile. Returning more is allowed: that is what the
 * contract is there to remove.
 */
export function Returns<Schema extends z.ZodType>(
  schema: Schema,
  status = 200,
): RouteDecorator<(...parameters: never[]) => Awaitable<z.input<Schema>>> {
  return applyDecorators(describeRoute({ response: { status, schema } }), HttpCode(status));
}

/**
 * Declares that a handler creates a resource and answers 201 with it. The
 * `Location` header is added: the path the request was sent to, followed by
 * the id of what the handler returned. The handler is checked against the
 * contract as with {@link Returns}.
 */
export function Creates<Schema extends z.ZodType<{ id: string }>>(
  schema: Schema,
): RouteDecorator<(...parameters: never[]) => Awaitable<z.input<Schema>>> {
  return applyDecorators(
    describeRoute({ response: { status: 201, schema, location: true } }),
    HttpCode(201),
  );
}

/** Declares that a handler answers 204 with no body, whatever it returns. */
export function ReturnsNothing(): MethodDecorator {
  return applyDecorators(describeRoute({ response: { status: 204 } }), HttpCode(204));
}

/** `/products/` becomes `/products`. Not an expression: one that ends in `/+$` is slow on a long run of slashes. */
function withoutTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 0 && path[end - 1] === '/') end--;
  return path.slice(0, end);
}

/** A handler returned something its contract does not allow: a bug, answered with 500. */
export class ResponseContractError extends Error {
  override readonly name = 'ResponseContractError';

  constructor(handler: string, issues: readonly z.core.$ZodIssue[]) {
    const fields = issues.map(
      (issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.code}`,
    );
    super(`${handler} returned a value that does not match its contract (${fields.join('; ')})`);
  }
}

/** Makes every answer what its route declared with {@link Returns} and its relatives. */
@Injectable()
export class ResponseContractInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler();
    const contract = routeContractOf(handler);
    const declared = contract.response;
    if (!declared) return next.handle();

    return next.handle().pipe(
      map((value: unknown) => {
        if (!declared.schema) return undefined;

        const result = declared.schema.safeParse(value);
        if (!result.success) {
          throw new ResponseContractError(
            `${context.getClass().name}.${handler.name}`,
            result.error.issues,
          );
        }

        const http = context.switchToHttp();
        const response = http.getResponse<Response>();
        if (declared.location) {
          const collection = withoutTrailingSlashes(http.getRequest<Request>().path);
          response.location(`${collection}/${(result.data as { id: string }).id}`);
        }
        if (contract.cache)
          applyPublicCache(response, contract.cache, contract.varies, result.data);
        if (contract.versioned) {
          response.setHeader('ETag', versionTag((result.data as { version: number }).version));
        }
        return result.data;
      }),
    );
  }
}
