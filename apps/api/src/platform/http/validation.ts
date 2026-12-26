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
import type * as z from 'zod';
import { describeRouteOfParameter } from './contract.js';
import { ProblemException } from './problem.js';

type Source = FieldError['in'];

/** Details of a Zod issue that are safe and useful to hand to the client. */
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

/** Parses one part of a request with a contract, or answers 400 naming every invalid field. */
export class ZodValidationPipe<Schema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<Schema>
> {
  constructor(
    private readonly schema: Schema,
    private readonly source: Source,
  ) {}

  transform(value: unknown): z.output<Schema> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
      errors: result.error.issues.map((issue) => toFieldError(issue, this.source)),
    });
  }
}

/**
 * The JSON body of the request, parsed with a contract. The handler receives
 * the parsed value; the same contract describes the body in the API
 * description, so it needs a name: `.meta({ id: 'CreateProduct' })`.
 */
export function ValidBody(schema: z.ZodType): ParameterDecorator {
  return (target, method, index) => {
    Body(new ZodValidationPipe(schema, 'body'))(target, method, index);
    describeRouteOfParameter(target, method, { body: schema, problems: [400] });
  };
}

/**
 * The query string of the request, parsed with an object contract. Each of its
 * fields is described as one query parameter.
 */
export function ValidQuery(schema: z.ZodType): ParameterDecorator {
  return (target, method, index) => {
    Query(new ZodValidationPipe(schema, 'query'))(target, method, index);
    describeRouteOfParameter(target, method, { query: schema, problems: [400] });
  };
}

class IdPipe implements PipeTransform<unknown, string> {
  constructor(private readonly name: string) {}

  transform(value: unknown): string {
    const result = idSchema.safeParse(value);
    if (result.success) return result.data;
    throw new ProblemException(400, PROBLEM_CODES.invalidId, {
      errors: [{ path: this.name, in: 'path', code: PROBLEM_CODES.invalidId }],
    });
  }
}

/**
 * A record id from the path. Text that is not an id is answered with 400
 * before any query runs; an id that matches no record is the handler's 404,
 * which it declares with `@Problems(404)`. The description is what the API
 * description says about the parameter.
 */
export function IdParam(name = 'id', description = 'The id of the record.'): ParameterDecorator {
  return (target, method, index) => {
    Param(name, new IdPipe(name))(target, method, index);
    describeRouteOfParameter(target, method, {
      parameter: { name, in: 'path', required: true, schema: idSchema, description },
      problems: [400],
    });
  };
}

class SlugPipe implements PipeTransform<unknown, string> {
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

/**
 * A slug from the path: the readable name a record has in a URL. Text that
 * could not be a slug is answered with 400 before any query runs; a slug that
 * matches no record is the handler's 404, which it declares with
 * `@Problems(404)`.
 */
export function SlugParam(
  name = 'slug',
  description = 'The slug of the record: its readable name in a URL.',
): ParameterDecorator {
  return (target, method, index) => {
    Param(name, new SlugPipe(name))(target, method, index);
    describeRouteOfParameter(target, method, {
      parameter: { name, in: 'path', required: true, schema: slugSchema, description },
      problems: [400],
    });
  };
}

const readIdempotencyKey = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const key = context.switchToHttp().getRequest<Request>().get(IDEMPOTENCY_KEY_HEADER);
  if (key === undefined || key === '') {
    throw new ProblemException(400, PROBLEM_CODES.idempotencyKeyRequired);
  }
  if (!idempotencyKeySchema.safeParse(key).success) {
    throw new ProblemException(400, PROBLEM_CODES.idempotencyKeyInvalid);
  }
  return key;
});

/**
 * The `Idempotency-Key` header, required on a write that must not happen
 * twice. The handler stores the key with what it creates, under a unique
 * constraint, and answers a repeat with the first result.
 */
export function IdempotencyKey(): ParameterDecorator {
  return (target, method, index) => {
    readIdempotencyKey()(target, method, index);
    describeRouteOfParameter(target, method, {
      parameter: {
        name: IDEMPOTENCY_KEY_HEADER,
        in: 'header',
        required: true,
        schema: idempotencyKeySchema,
        description: 'A value unique to this attempt, such as a UUID. Repeat it when retrying.',
        component: 'IdempotencyKey',
      },
      problems: [400],
    });
  };
}
