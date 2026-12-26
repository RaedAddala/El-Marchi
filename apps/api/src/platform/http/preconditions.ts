import { PROBLEM_CODES } from '@el-marchi/contracts';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import * as z from 'zod';
import {
  describeRoute,
  describeRouteOfParameter,
  type Awaitable,
  type RouteDecorator,
} from './contract.js';
import { ProblemException } from './problem.js';

export const IF_MATCH_HEADER = 'If-Match';

/**
 * The `ETag` of a record that several people may edit: its `version`, in
 * quotes. A read sends it; the edit that follows sends it back in `If-Match`.
 */
export function versionTag(version: number): string {
  return `"${version}"`;
}

/** The largest `version` a record can have: the largest `integer` of PostgreSQL. */
const LARGEST_VERSION = 2_147_483_647;

/**
 * One tag as {@link versionTag} writes it. A list of tags, `*` and weak tags
 * are not accepted, and neither is a number no record can have: the database
 * would refuse to compare it, and the answer would be an error of ours.
 */
const ifMatchSchema = z
  .string()
  .regex(/^"(0|[1-9]\d{0,9})"$/)
  .refine((tag) => Number(tag.slice(1, -1)) <= LARGEST_VERSION);

const readIfMatch = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const header = context.switchToHttp().getRequest<Request>().get(IF_MATCH_HEADER);
  if (header === undefined || header === '') {
    throw new ProblemException(428, PROBLEM_CODES.preconditionRequired);
  }
  if (!ifMatchSchema.safeParse(header).success) {
    throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
      errors: [{ path: IF_MATCH_HEADER, in: 'header', code: 'invalid_format' }],
    });
  }
  return Number(header.slice(1, -1));
});

/**
 * The version of the record the client last read, from the `If-Match` header,
 * required on an edit of a record that several people may change. Without the
 * header the answer is 428. The handler compares the number with the record's
 * current version, in the statement that writes, and when they differ throws
 * `new ProblemException(412, PROBLEM_CODES.preconditionFailed)`.
 */
export function IfMatch(): ParameterDecorator {
  return (target, method, index) => {
    readIfMatch()(target, method, index);
    describeRouteOfParameter(target, method, {
      parameter: {
        name: IF_MATCH_HEADER,
        in: 'header',
        required: true,
        schema: ifMatchSchema,
        description:
          'The `ETag` received when the record was last read. The edit is refused if the record changed since.',
        component: 'IfMatch',
      },
      problems: [400, 412, 428],
    });
  };
}

/**
 * Declares that a handler answers with a record several people may edit: the
 * `version` of what it returns is sent as the `ETag`, which the client sends
 * back in `If-Match` with its next edit. For a read, and for the edit itself,
 * whose answer carries the new version. The compiler refuses it on a handler
 * that returns no `version`.
 */
export function Versioned(): RouteDecorator<
  (...parameters: never[]) => Awaitable<{ version: number }>
> {
  return describeRoute({ versioned: true });
}
