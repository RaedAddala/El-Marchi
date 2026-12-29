import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface ClientInfo {
  readonly address: string | null;
  readonly userAgent: string | null;
}

const MAX_USER_AGENT_LENGTH = 300;

/** An IPv4 address on a dual-stack socket: `::ffff:192.0.2.1`. */
const IPV4_IN_IPV6 = /^::ffff:(?=\d+\.)/;

export function clientOf(request: Request): ClientInfo {
  return {
    address: request.ip?.replace(IPV4_IN_IPV6, '') ?? null,
    userAgent: request.get('user-agent')?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
  };
}

export const Client = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  clientOf(context.switchToHttp().getRequest<Request>()),
);
