import { createParamDecorator, type ExecutionContext, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { describeRoute } from '../../platform/http/contract.js';
import type { WebhookMessage } from './payment-provider.js';

/** Open to everybody, without the proof that one of our pages sent it. */
export const Webhook = (): MethodDecorator => describeRoute({ webhook: true });

/** As it came: only the provider can tell what it says. */
export const Message = createParamDecorator(
  (_data: unknown, context: ExecutionContext): WebhookMessage => {
    const request = context.switchToHttp().getRequest<RawBodyRequest<Request>>();
    const { headers, rawBody, originalUrl } = request;
    const [, query = ''] = originalUrl.split('?');
    return { headers, query: new URLSearchParams(query), body: rawBody ?? Buffer.alloc(0) };
  },
);
