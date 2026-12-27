import { HttpErrorResponse } from '@angular/common/http';
import { type FieldError, type Problem, PROBLEM_CODES, problemSchema } from '@el-marchi/contracts';

const UNREACHABLE = 'unreachable';

export class ApiProblem extends Error {
  override readonly name = 'ApiProblem';
  readonly code: string;
  readonly status: number;
  readonly params: NonNullable<Problem['params']>;
  readonly fields: readonly FieldError[];

  constructor(
    status: number,
    problem?: Problem,
    options?: ErrorOptions,
    /** Seconds, when the API says how long to wait. */
    readonly retryAfter?: number,
  ) {
    super(problem?.code ?? UNREACHABLE, options);
    this.code = problem?.code ?? UNREACHABLE;
    this.status = status;
    this.params = problem?.params ?? {};
    this.fields = problem?.errors ?? [];
  }

  get isNotFound(): boolean {
    return this.status === 404 || this.code === PROBLEM_CODES.invalidId;
  }
}

export function problemOf(error: unknown): ApiProblem {
  if (error instanceof ApiProblem) return error;
  // A resource wraps what is not an `Error`, as the errors of HttpClient.
  const cause = error instanceof Error && error.cause !== undefined ? error.cause : error;
  if (cause instanceof HttpErrorResponse) {
    const problem = problemSchema.safeParse(cause.error);
    const wait = Number(cause.headers.get('Retry-After') ?? 0);
    return new ApiProblem(cause.status, problem.data, { cause }, wait > 0 ? wait : undefined);
  }
  return new ApiProblem(0, undefined, { cause: error });
}
