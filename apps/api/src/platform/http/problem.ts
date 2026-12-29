import { PROBLEM_CODES, type FieldError, type Problem } from '@el-marchi/contracts';
import { HttpException } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import { databaseFailure, PG_ERROR } from '../db/errors.js';

interface ProblemDetails {
  readonly params?: Problem['params'];
  readonly errors?: readonly FieldError[];
  readonly retryAfter?: number;
  /** For the log. Never sent to the client. */
  readonly cause?: unknown;
}

export class ProblemException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    readonly details: ProblemDetails = {},
  ) {
    super(code, status, { cause: details.cause });
  }
}

export const notFound = (): ProblemException => new ProblemException(404, PROBLEM_CODES.notFound);

export const refused = (code: string, params?: Problem['params']): ProblemException =>
  new ProblemException(409, code, params && { params });

const CODE_BY_STATUS: Readonly<Record<number, string>> = {
  400: PROBLEM_CODES.badRequest,
  401: PROBLEM_CODES.unauthenticated,
  403: PROBLEM_CODES.forbidden,
  404: PROBLEM_CODES.notFound,
  405: PROBLEM_CODES.methodNotAllowed,
  409: PROBLEM_CODES.conflict,
  412: PROBLEM_CODES.preconditionFailed,
  413: PROBLEM_CODES.payloadTooLarge,
  415: PROBLEM_CODES.unsupportedMediaType,
  428: PROBLEM_CODES.preconditionRequired,
  429: PROBLEM_CODES.tooManyRequests,
  503: PROBLEM_CODES.serviceUnavailable,
};

export function problem(status: number, code: string, details: ProblemDetails = {}): Problem {
  return {
    type: 'about:blank',
    title: STATUS_CODES[status] ?? 'Error',
    status,
    code,
    ...(details.params && { params: details.params }),
    ...(details.errors?.length && { errors: [...details.errors] }),
  };
}

export function toProblem(error: unknown): Problem {
  if (error instanceof ProblemException) {
    return problem(error.getStatus(), error.code, error.details);
  }

  if (error instanceof HttpException) {
    const status = error.getStatus();
    const fallback = status >= 500 ? PROBLEM_CODES.internalError : PROBLEM_CODES.badRequest;
    return problem(status, CODE_BY_STATUS[status] ?? fallback);
  }

  switch (databaseFailure(error)?.code) {
    case PG_ERROR.uniqueViolation:
    case PG_ERROR.foreignKeyViolation:
      return problem(409, PROBLEM_CODES.conflict);
    case PG_ERROR.queryCanceled:
      return problem(503, PROBLEM_CODES.serviceUnavailable);
    case PG_ERROR.invalidTextRepresentation:
      return problem(400, PROBLEM_CODES.badRequest);
    case undefined:
    default:
      return problem(500, PROBLEM_CODES.internalError);
  }
}

/** Without parameters and row values: they can be personal data. */
export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };

  const failure = databaseFailure(error);
  return {
    type: error.name,
    message: failure ? failure.message : error.message,
    stack: error.stack,
    ...(failure && {
      sqlState: failure.code,
      table: failure.table,
      column: failure.column,
      constraint: failure.constraint,
    }),
  };
}
