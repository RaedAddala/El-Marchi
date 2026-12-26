import { PROBLEM_CODES, type FieldError, type Problem } from '@el-marchi/contracts';
import { HttpException } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import { databaseFailure, PG_ERROR } from '../db/errors.js';

export interface ProblemDetails {
  /** Values the client substitutes into the translated message for the code. */
  readonly params?: Problem['params'];
  /** The invalid fields, when the request itself was wrong. */
  readonly errors?: readonly FieldError[];
  /** What caused it, for the log. Never sent to the client. */
  readonly cause?: unknown;
}

/**
 * The one way to answer with an error: an HTTP status and a stable code that
 * the web app translates. There is no message, because nothing the API says is
 * shown to people as it is.
 */
export class ProblemException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    readonly details: ProblemDetails = {},
  ) {
    super(code, status, { cause: details.cause });
  }
}

/** Codes for errors that carry a status and nothing more specific. */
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

/** Builds the body of an error response. */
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

/**
 * Turns anything a request handler can throw into the body to answer with.
 * An error this function does not recognise becomes a 500 that says nothing
 * about what went wrong.
 */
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
    // A row with this unique value exists already, or the row is still referred to.
    case PG_ERROR.uniqueViolation:
    case PG_ERROR.foreignKeyViolation:
      return problem(409, PROBLEM_CODES.conflict);
    // Text that is not a valid uuid, number or enum value reached a typed column.
    case PG_ERROR.invalidTextRepresentation:
      return problem(400, PROBLEM_CODES.badRequest);
    // Not an error of the database, or one of its errors that no client caused.
    case undefined:
    default:
      return problem(500, PROBLEM_CODES.internalError);
  }
}

/**
 * What to write to the log about an error: its kind, message and stack, and
 * what the database reported. Statement parameters and row values are left
 * out, because they can be personal data.
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };

  const failure = databaseFailure(error);
  return {
    type: error.name,
    // Drizzle's message is the statement itself; the database's own message says what failed.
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
