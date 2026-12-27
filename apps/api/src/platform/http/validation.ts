import {
  IDEMPOTENCY_KEY_HEADER,
  idempotencyKeySchema,
  idSchema,
  PROBLEM_CODES,
  slugSchema,
  type FieldError,
} from '@el-marchi/contracts';
import {
  Body,
  createParamDecorator,
  Param,
  Query,
  type ExecutionContext,
  type PipeTransform,
} from '@nestjs/common';
import type { Request } from 'express';
import * as z from 'zod';
import { ProblemException } from './problem.js';

type Source = FieldError['in'];

/** What of a Zod issue is sent to the client. Never the value itself. */
const ISSUE_PARAMS = ['minimum', 'maximum', 'expected', 'format', 'origin', 'divisor'] as const;

function toFieldError(issue: z.core.$ZodIssue, source: Source): FieldError {
  const params: Record<string, string | number | boolean> = {};
  for (const name of ISSUE_PARAMS) {
    const value = (issue as unknown as Record<string, unknown>)[name];
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      params[name] = value;
    }
  }
  return {
    path: issue.path.map(String).join('.'),
    in: source,
    code: issue.code,
    ...(Object.keys(params).length > 0 && { params }),
  };
}

class ZodValidationPipe implements PipeTransform {
  constructor(
    private readonly schema: z.core.$ZodType,
    private readonly source: Source,
  ) {}

  transform(value: unknown): unknown {
    const result = z.safeParse(this.schema, value);
    if (result.success) return result.data;
    throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
      errors: result.error.issues.map((issue) => toFieldError(issue, this.source)),
    });
  }
}

export const ValidBody = (schema: z.core.$ZodType) => Body(new ZodValidationPipe(schema, 'body'));
export const ValidQuery = (schema: z.core.$ZodType) =>
  Query(new ZodValidationPipe(schema, 'query'));

class IdPipe implements PipeTransform {
  constructor(private readonly name: string) {}

  transform(value: unknown): string {
    const result = idSchema.safeParse(value);
    if (result.success) return result.data;
    throw new ProblemException(400, PROBLEM_CODES.invalidId, {
      errors: [{ path: this.name, in: 'path', code: PROBLEM_CODES.invalidId }],
    });
  }
}

class SlugPipe implements PipeTransform {
  constructor(private readonly name: string) {}

  transform(value: unknown): string {
    const result = slugSchema.safeParse(value);
    if (result.success) return result.data;
    throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
      errors: result.error.issues.map((issue) => ({
        ...toFieldError(issue, 'path'),
        path: this.name,
      })),
    });
  }
}

export const IdParam = (name = 'id') => Param(name, new IdPipe(name));
export const SlugParam = (name = 'slug') => Param(name, new SlugPipe(name));

/**
 * The handler stores it under a unique constraint and answers a repeat with the first result.
 */
export const IdempotencyKey = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const key = context.switchToHttp().getRequest<Request>().get(IDEMPOTENCY_KEY_HEADER);
  if (!key) throw new ProblemException(400, PROBLEM_CODES.idempotencyKeyRequired);
  if (!idempotencyKeySchema.safeParse(key).success) {
    throw new ProblemException(400, PROBLEM_CODES.idempotencyKeyInvalid);
  }
  return key;
});
