import { PROBLEM_CODES } from '@el-marchi/contracts';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { describeRoute, type Awaitable, type RouteDecorator } from './contract.js';
import { ProblemException } from './problem.js';

export const IF_MATCH_HEADER = 'If-Match';

export function versionTag(version: number): string {
  return `"${version}"`;
}

const VERSION_TAG = /^"(0|[1-9]\d{0,9})"$/;
/** The largest `integer` of PostgreSQL, which would fail to compare a larger one. */
const LARGEST_VERSION = 2_147_483_647;

/** The handler compares it in the statement that writes, and answers 412 when it differs. */
export const IfMatch = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const header = context.switchToHttp().getRequest<Request>().get(IF_MATCH_HEADER);
  if (!header) throw new ProblemException(428, PROBLEM_CODES.preconditionRequired);
  const version = Number(VERSION_TAG.exec(header)?.[1]);
  if (version <= LARGEST_VERSION) return version;
  throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
    errors: [{ path: IF_MATCH_HEADER, in: 'header', code: 'invalid_format' }],
  });
});

export function Versioned(): RouteDecorator<
  (...parameters: never[]) => Awaitable<{ version: number }>
> {
  return describeRoute({ versioned: true });
}
