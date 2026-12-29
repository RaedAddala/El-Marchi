import {
  PROBLEM_CODES,
  PROBLEM_CONTENT_TYPE,
  problemSchema,
  REQUEST_ID_HEADER,
} from '@el-marchi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { versionTag } from '../src/platform/http/preconditions.js';
import { startTestApp, withApp, type TestApp } from './support/app.js';
import { CURRENT_VERSION, KNOWN_ID, SamplesController } from './support/samples.js';

describe('the HTTP platform, seen through sample routes', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ controllers: [SamplesController] });
  });

  afterAll(async () => {
    await api.close();
  });

  describe('request validation', () => {
    it('passes the parsed body to the handler, defaults applied and unknown fields dropped', async () => {
      const response = await api.http
        .post('/api/v1/samples')
        .send({ key: 'lamp', value: 'brass', admin: true })
        .expect(201);

      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        key: 'lamp',
        value: 'brass',
      });
    });

    it('rejects bad input with a problem that carries a code and names each field', async () => {
      const response = await api.http
        .post('/api/v1/samples')
        .send({ key: 'ab', quantity: 0 })
        .expect(400);

      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
      const problem = problemSchema.parse(response.body);
      expect(problem).toMatchObject({
        type: 'about:blank',
        title: 'Bad Request',
        status: 400,
        code: PROBLEM_CODES.validationFailed,
        instance: '/api/v1/samples',
      });
      expect(problem.errors).toEqual([
        { path: 'key', in: 'body', code: 'too_small', params: { minimum: 3, origin: 'string' } },
        { path: 'value', in: 'body', code: 'invalid_type', params: { expected: 'string' } },
        {
          path: 'quantity',
          in: 'body',
          code: 'too_small',
          params: { minimum: 1, origin: 'number' },
        },
      ]);
    });

    it('refuses a body above the size limit', async () => {
      const response = await api.http
        .post('/api/v1/samples')
        .send({ key: 'big', value: 'x'.repeat(150_000) })
        .expect(413);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.payloadTooLarge);
    });
  });

  describe('database errors', () => {
    it('answers 409 when a unique value exists already', async () => {
      await api.http.post('/api/v1/samples').send({ key: 'unique', value: 'first' }).expect(201);

      const response = await api.http
        .post('/api/v1/samples')
        .send({ key: 'unique', value: 'second' })
        .expect(409);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.conflict);
      expect(JSON.stringify(response.body)).not.toMatch(/settings|insert|second|pkey/i);
    });
  });

  describe('ids', () => {
    it('answers 400 to a malformed id', async () => {
      const response = await api.http.get('/api/v1/samples/42').expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.invalidId);
      expect(problem.errors).toEqual([{ path: 'id', in: 'path', code: PROBLEM_CODES.invalidId }]);
    });
  });

  describe('lists', () => {
    beforeAll(async () => {
      for (const key of ['list-apple', 'list-Zoo', 'list-école', 'list-100%', 'list-1000']) {
        await api.http.post('/api/v1/samples').send({ key, value: key.toUpperCase() }).expect(201);
      }
    });

    it('pages, with the total of all matches', async () => {
      const response = await api.http
        .get('/api/v1/samples')
        .query({ q: 'list-', pageSize: 2, page: 2 })
        .expect(200);

      expect(response.body).toMatchObject({ total: 5, page: 2, pageSize: 2 });
      expect(response.body).toHaveProperty('items.length', 2);
    });

    it('sorts by an offered field, in the order people read', async () => {
      const response = await api.http
        .get('/api/v1/samples')
        .query({ q: 'list-', sort: 'key', order: 'desc' })
        .expect(200);

      const keys = (response.body as { items: { key: string }[] }).items.map((item) => item.key);
      expect(keys).toEqual(['list-Zoo', 'list-école', 'list-apple', 'list-1000', 'list-100%']);
    });

    it('matches search text literally', async () => {
      const response = await api.http.get('/api/v1/samples').query({ q: '100%' }).expect(200);

      expect(response.body).toMatchObject({ total: 1, items: [{ key: 'list-100%' }] });
    });

    it('rejects a sort field that is not offered', async () => {
      const response = await api.http
        .get('/api/v1/samples')
        .query({ sort: 'updatedBy' })
        .expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.validationFailed);
      expect(problem.errors).toMatchObject([{ path: 'sort', in: 'query', code: 'invalid_value' }]);
    });
  });

  describe('Idempotency-Key', () => {
    it('is required', async () => {
      const response = await api.http.post('/api/v1/samples/payments').expect(400);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.idempotencyKeyRequired);
    });
  });

  describe('response contracts', () => {
    it('never sends a field the contract does not list', async () => {
      const response = await api.http.get('/api/v1/samples/wide').expect(200);

      expect(response.body).toEqual({ key: 'wide', value: 'row' });
    });

    it('answers 500 when a handler breaks its contract', async () => {
      const response = await api.http.get('/api/v1/samples/wrong').expect(500);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.internalError);
    });

    it('says where a created resource is', async () => {
      const response = await api.http
        .post('/api/v1/samples')
        .send({ key: 'located', value: 'here' })
        .expect(201);

      const { id } = response.body as { id: string };
      expect(response.headers['location']).toBe(`/api/v1/samples/${id}`);
    });

    it('sends no body with a 204, whatever the handler returned', async () => {
      const response = await api.http.delete(`/api/v1/samples/${KNOWN_ID}`).expect(204);

      expect(response.text).toBe('');
      expect(response.headers['content-type']).toBeUndefined();
    });
  });

  describe('If-Match, on a hand-written route', () => {
    const edit = () => api.http.patch('/api/v1/samples/revision');

    it('hands the version the client read to the handler, and sends the new one', async () => {
      const read = await api.http.get('/api/v1/samples/revision').expect(200);
      const response = await edit()
        .set('If-Match', read.headers['etag'] ?? '')
        .expect(200);

      expect(response.body).toEqual({ version: CURRENT_VERSION + 1 });
      expect(response.headers['etag']).toBe(versionTag(CURRENT_VERSION + 1));
    });

    it.each([
      ['any version', '*'],
      ['a version too large for the database to compare', '"9999999999"'],
    ])('refuses %s', async (_name, header) => {
      const response = await edit().set('If-Match', header).expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.validationFailed);
      expect(problem.errors).toEqual([{ path: 'If-Match', in: 'header', code: 'invalid_format' }]);
    });
  });

  describe('caching', () => {
    it('forbids it by default, also for an error', async () => {
      const byDefault = await api.http.get(`/api/v1/samples/${KNOWN_ID}`).expect(200);
      const failed = await api.http.get('/api/v1/samples/crash').expect(500);

      expect(byDefault.headers['cache-control']).toBe('no-store');
      expect(failed.headers['cache-control']).toBe('no-store');
    });

    it('answers 304 with no body while the copy a client holds is current', async () => {
      const first = await api.http.get('/api/v1/samples/cacheable').expect(200);
      const tag = first.headers['etag'] ?? '';

      const again = await api.http
        .get('/api/v1/samples/cacheable')
        .set('If-None-Match', tag)
        .expect(304);

      expect(again.text).toBe('');
      expect(again.headers).toMatchObject({
        etag: tag,
        'cache-control': 'public, max-age=60',
        vary: 'X-Locale, Cookie, Accept-Language',
      });
    });

    it('answers in full when the copy is of another answer', async () => {
      const french = await api.http.get('/api/v1/samples/cacheable').set('X-Locale', 'fr');
      const arabic = await api.http
        .get('/api/v1/samples/cacheable')
        .set('X-Locale', 'ar')
        .set('If-None-Match', french.headers['etag'] ?? '')
        .expect(200);

      expect(arabic.body).toEqual({ locale: 'ar' });
      expect(arabic.headers['etag']).not.toBe(french.headers['etag']);
    });
  });

  describe('errors', () => {
    it('answers an unexpected error with 500 and nothing about its cause', async () => {
      const response = await api.http.get('/api/v1/samples/crash').expect(500);

      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
      expect(problemSchema.parse(response.body)).toMatchObject({
        status: 500,
        code: PROBLEM_CODES.internalError,
        title: 'Internal Server Error',
      });
      expect(JSON.stringify(response.body)).not.toMatch(/hunter2|postgres|stack|Error:/);
    });

    it('gives up on a query without an end, and says that it may work later', async () => {
      const response = await api.http.get('/api/v1/samples/endless').expect(503);
      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.serviceUnavailable);
    }, 15_000);

    it('answers an unknown path, inside or outside the prefix, or method with a problem', async () => {
      for (const [method, path] of [
        ['get', '/api/v1/nothing-here'],
        ['get', '/nothing-here'],
        ['delete', '/api/v1/samples'],
      ] as const) {
        const response = await api.http[method](`${path}?token=abc`).expect(404);
        expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
        expect(problemSchema.parse(response.body)).toMatchObject({
          code: PROBLEM_CODES.notFound,
          instance: path,
        });
      }
    });
  });

  describe('request ids', () => {
    it('gives every response an id, repeats it in a problem, and keeps one a proxy set', async () => {
      const idOf = async (sent?: string) => {
        const asked = api.http.get('/api/v1/nothing-here');
        const response = await (sent === undefined ? asked : asked.set(REQUEST_ID_HEADER, sent));
        const id = response.headers[REQUEST_ID_HEADER.toLowerCase()];
        expect(problemSchema.parse(response.body).requestId).toBe(id);
        return id;
      };

      expect(await idOf()).toMatch(/^[0-9a-f-]{36}$/);
      expect(await idOf('proxy-7f3a9c21')).toBe('proxy-7f3a9c21');
      expect(await idOf('<script>alert(1)</script>')).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  describe('security defaults', () => {
    it('sends the security headers and does not name the framework', async () => {
      const response = await api.http.get('/api/v1/samples/cacheable').expect(200);

      expect(response.headers).toMatchObject({
        'content-security-policy': "default-src 'none';frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
        'strict-transport-security': 'max-age=31536000',
        'cross-origin-resource-policy': 'same-origin',
        'referrer-policy': 'no-referrer',
      });
      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('limits how often one address may call, and says when to come back', async () => {
      await api.http.get('/api/v1/samples/limited').expect(200);
      await api.http.get('/api/v1/samples/limited').expect(200);
      const response = await api.http.get('/api/v1/samples/limited').expect(429);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.tooManyRequests);
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
      await api.http.get('/api/v1/config').expect(200);
    });

    it('counts every route against one limit for the address', async () => {
      const remaining = async (path: string) =>
        Number((await api.http.get(path).expect(200)).headers['x-ratelimit-remaining']);

      const afterOneRoute = await remaining('/api/v1/config');

      expect(afterOneRoute).toBeGreaterThan(0);
      expect(await remaining('/api/v1/samples/locale')).toBe(afterOneRoute - 1);
      expect(await remaining('/api/v1/config')).toBe(afterOneRoute - 2);
    });
  });
});

it('ignores X-Forwarded-For unless a proxy is trusted', async () => {
  await withApp({ controllers: [SamplesController] }, async (api) => {
    for (const [last, status] of [
      [1, 200],
      [2, 200],
      [3, 429],
    ] as const) {
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', `203.0.113.${String(last)}`)
        .expect(status);
    }
  });
});
