import { createParamDecorator, type ExecutionContext, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { describeRoute } from '../../platform/http/contract.js';
import type { WebhookMessage } from './payment-provider.js';

export const Webhook = (): MethodDecorator => describeRoute({ webhook: true });

export const Message = createParamDecorator(
  (_data: unknown, context: ExecutionContext): WebhookMessage => {
    const request = context.switchToHttp().getRequest<RawBodyRequest<Request>>();
    const { headers, rawBody, originalUrl } = request;
    const [, query = ''] = originalUrl.split('?');
    return { headers, query: new URLSearchParams(query), body: rawBody ?? Buffer.alloc(0) };
  },
);
