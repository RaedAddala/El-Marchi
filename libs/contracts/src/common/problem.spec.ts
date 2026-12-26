import { describe, expect, it } from 'vitest';
import { problemSchema } from './problem.js';

describe('problemSchema', () => {
  const minimal = {
    type: 'about:blank',
    title: 'Not Found',
    status: 404,
    code: 'not_found',
  };

  it('accepts the required members alone', () => {
    expect(problemSchema.parse(minimal)).toEqual(minimal);
  });

  it('accepts parameters and field errors', () => {
    const problem = {
      ...minimal,
      status: 400,
      code: 'validation_failed',
      detail: 'pageSize must be at most 100',
      instance: '/api/v1/products',
      params: { max: 100 },
      requestId: '0199c0de-0000-7000-8000-000000000000',
      errors: [{ path: 'pageSize', in: 'query', code: 'too_big', params: { maximum: 100 } }],
    };
    expect(problemSchema.parse(problem)).toEqual(problem);
  });

  it('requires a field error to say where the field was sent', () => {
    const errors = [{ path: 'pageSize', code: 'too_big' }];
    expect(problemSchema.safeParse({ ...minimal, errors }).success).toBe(false);
  });

  it('requires a code', () => {
    const { code: _code, ...withoutCode } = minimal;
    expect(problemSchema.safeParse(withoutCode).success).toBe(false);
  });

  it.each([200, 399, 600, 404.5])('rejects status %s', (status) => {
    expect(problemSchema.safeParse({ ...minimal, status }).success).toBe(false);
  });

  it('rejects a parameter that is not a string, number or boolean', () => {
    expect(problemSchema.safeParse({ ...minimal, params: { limit: { max: 1 } } }).success).toBe(
      false,
    );
  });
});
