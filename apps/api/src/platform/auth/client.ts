import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface ClientInfo {
  readonly address: string | null;
  readonly userAgent: string | null;
}

/** A browser's name for itself is under 200 characters; what is longer was made up. */
const MAX_USER_AGENT_LENGTH = 300;

/** How a server that listens on both kinds of address writes an IPv4 one: `::ffff:192.0.2.1`. */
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
