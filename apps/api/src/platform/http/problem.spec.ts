import { PROBLEM_CODES, problemSchema } from '@el-marchi/contracts';
import { ForbiddenException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { describeError, ProblemException, toProblem } from './problem.js';

/** An error shaped like the one Drizzle throws around the driver's error. */
function queryError(sqlState: string, extra: Record<string, string> = {}): Error {
  const fromServer = Object.assign(new Error('duplicate key value violates unique constraint'), {
    code: sqlState,
    severity: 'ERROR',
    detail: 'Key (email)=(amal@example.test) already exists.',
    table: 'users',
    constraint: 'users_email_unique',
    ...extra,
  });
  return new Error('Failed query: insert into "users" ("email") values ($1)', {
    cause: fromServer,
  });
}

describe('toProblem', () => {
  it('uses the status, code and details of a ProblemException', () => {
    const problem = toProblem(
      new ProblemException(422, 'out_of_stock', { params: { available: 2 } }),
    );

    expect(problemSchema.parse(problem)).toEqual({
      type: 'about:blank',
      title: 'Unprocessable Entity',
      status: 422,
      code: 'out_of_stock',
      params: { available: 2 },
    });
  });

  it.each([
    [new ForbiddenException(), 403, PROBLEM_CODES.forbidden],
    [new ServiceUnavailableException(), 503, PROBLEM_CODES.serviceUnavailable],
    [new HttpException('I am a teapot', 418), 418, PROBLEM_CODES.badRequest],
    [new HttpException('Bad gateway', 502), 502, PROBLEM_CODES.internalError],
  ])('gives a framework error a code for its status', (error, status, code) => {
    expect(toProblem(error)).toMatchObject({ status, code });
  });

  it.each([
    ['a unique violation', '23505', 409, PROBLEM_CODES.conflict],
    ['a foreign-key violation', '23503', 409, PROBLEM_CODES.conflict],
    ['text that is not valid for its column', '22P02', 400, PROBLEM_CODES.badRequest],
    ['any other database error', '57014', 500, PROBLEM_CODES.internalError],
  ])('maps %s', (_name, sqlState, status, code) => {
    expect(toProblem(queryError(sqlState))).toMatchObject({ status, code });
  });

  it('does not mistake a network error code for a database error', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });

    expect(toProblem(refused)).toMatchObject({ status: 500, code: PROBLEM_CODES.internalError });
  });

  it.each([[new Error('boom')], ['a string'], [undefined], [{ status: 200 }]])(
    'answers anything else with a bare 500',
    (thrown) => {
      expect(toProblem(thrown)).toEqual({
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
        code: PROBLEM_CODES.internalError,
      });
    },
  );
});

describe('describeError', () => {
  it('says what the database reported, without the statement or its values', () => {
    const described = describeError(queryError('23505'));

    expect(described).toMatchObject({
      message: 'duplicate key value violates unique constraint',
      sqlState: '23505',
      table: 'users',
      constraint: 'users_email_unique',
    });
    expect(JSON.stringify(described)).not.toMatch(/amal|example\.test|Key \(email\)/);
  });

  it('describes an ordinary error by its kind, message and stack', () => {
    const described = describeError(new TypeError('not a function'));

    expect(described).toMatchObject({ type: 'TypeError', message: 'not a function' });
    expect(described['stack']).toContain('TypeError: not a function');
  });

  it('copes with something that is not an error', () => {
    expect(describeError('oops')).toEqual({ type: 'string' });
  });
});
