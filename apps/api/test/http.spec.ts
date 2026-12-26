import {
  IDEMPOTENCY_KEY_HEADER,
  MAX_IDEMPOTENCY_KEY_LENGTH,
  MAX_PAGE,
  PROBLEM_CODES,
  PROBLEM_CONTENT_TYPE,
  problemSchema,
  REQUEST_ID_HEADER,
} from '@el-marchi/contracts';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IF_MATCH_HEADER, versionTag } from '../src/platform/http/preconditions.js';
import { startTestApp, type TestApp } from './support/app.js';
import { CURRENT_VERSION, KNOWN_ID, SamplesController } from './support/samples.js';

/**
 * The weak tag Express adds to a body when its `etag` setting is left on (the
 * formula of the `etag` package). Sent back, it made Express answer 304.
 */
function tagExpressWouldAdd(body: string): string {
  const hash = createHash('sha1').update(body, 'utf8').digest('base64').slice(0, 27);
  return `W/"${Buffer.byteLength(body).toString(16)}-${hash}"`;
}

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

    it('rejects a body that is not JSON', async () => {
      const response = await api.http
        .post('/api/v1/samples')
        .set('Content-Type', 'application/json')
        .send('{"key": ')
        .expect(400);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.badRequest);
    });

    it('does not read a form-encoded body', async () => {
      const response = await api.http
        .post('/api/v1/samples')
        .type('form')
        .send({ key: 'lamp', value: 'brass' })
        .expect(400);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.validationFailed);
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
      // Nothing about the statement or its values leaves the API.
      expect(JSON.stringify(response.body)).not.toMatch(/settings|insert|second|pkey/i);
    });
  });

  describe('ids', () => {
    it('accepts a well-formed id', async () => {
      const response = await api.http.get(`/api/v1/samples/${KNOWN_ID}`).expect(200);

      expect(response.body).toEqual({ id: KNOWN_ID, key: 'known', value: 'sample' });
    });

    it('answers 400 to a malformed id', async () => {
      const response = await api.http.get('/api/v1/samples/42').expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.invalidId);
      expect(problem.errors).toEqual([{ path: 'id', in: 'path', code: PROBLEM_CODES.invalidId }]);
    });

    it('answers 404, with the code the handler chose, to an id that matches nothing', async () => {
      const response = await api.http
        .get('/api/v1/samples/0199c0de-0000-7000-8000-00000000ffff')
        .expect(404);

      expect(problemSchema.parse(response.body).code).toBe('sample_not_found');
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
      // Not byte order: capitals do not come first and accented letters do not come last.
      expect(keys).toEqual(['list-Zoo', 'list-école', 'list-apple', 'list-1000', 'list-100%']);
    });

    it('matches search text literally', async () => {
      const response = await api.http.get('/api/v1/samples').query({ q: '100%' }).expect(200);

      expect(response.body).toMatchObject({ total: 1, items: [{ key: 'list-100%' }] });
    });

    it.each([
      ['a sort field that is not offered', { sort: 'updatedBy' }, 'sort', 'invalid_value'],
      ['a page size above the cap', { pageSize: 101 }, 'pageSize', 'too_big'],
      ['page zero', { page: 0 }, 'page', 'too_small'],
      ['a page past the last one allowed', { page: MAX_PAGE + 1 }, 'page', 'too_big'],
    ])('rejects %s', async (_name, query, path, code) => {
      const response = await api.http.get('/api/v1/samples').query(query).expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.validationFailed);
      expect(problem.errors).toMatchObject([{ path, in: 'query', code }]);
    });
  });

  describe('Idempotency-Key', () => {
    it('hands the key to the handler', async () => {
      const response = await api.http
        .post('/api/v1/samples/payments')
        .set(IDEMPOTENCY_KEY_HEADER, KNOWN_ID)
        .expect(201);

      expect(response.body).toEqual({ key: KNOWN_ID });
    });

    it('is required', async () => {
      const response = await api.http.post('/api/v1/samples/payments').expect(400);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.idempotencyKeyRequired);
    });

    it.each([
      ['with a space', 'two words'],
      ['that is too long', 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH + 1)],
    ])('refuses a key %s', async (_name, key) => {
      const response = await api.http
        .post('/api/v1/samples/payments')
        .set(IDEMPOTENCY_KEY_HEADER, key)
        .expect(400);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.idempotencyKeyInvalid);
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

    it('sends the version of a record as its ETag', async () => {
      const response = await api.http.get('/api/v1/samples/revision').expect(200);

      expect(response.headers['etag']).toBe(versionTag(CURRENT_VERSION));
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('hands the version the client read to the handler, and sends the new one', async () => {
      const read = await api.http.get('/api/v1/samples/revision').expect(200);
      const response = await edit()
        .set(IF_MATCH_HEADER, read.headers['etag'] ?? '')
        .expect(200);

      expect(response.body).toEqual({ version: CURRENT_VERSION + 1 });
      expect(response.headers['etag']).toBe(versionTag(CURRENT_VERSION + 1));
    });

    it('answers 428 when the header is missing', async () => {
      const response = await edit().expect(428);

      expect(problemSchema.parse(response.body)).toMatchObject({
        title: 'Precondition Required',
        code: PROBLEM_CODES.preconditionRequired,
      });
    });

    it('answers 412 when the handler finds the version stale', async () => {
      const response = await edit()
        .set(IF_MATCH_HEADER, versionTag(CURRENT_VERSION - 1))
        .expect(412);

      expect(problemSchema.parse(response.body)).toMatchObject({
        title: 'Precondition Failed',
        code: PROBLEM_CODES.preconditionFailed,
      });
    });

    it.each([
      ['a bare number', '3'],
      ['a weak tag', 'W/"3"'],
      ['any version', '*'],
      ['several tags', '"3", "4"'],
      ['a tag that is not a version', '"abc"'],
      ['a version larger than any record can have', '"2147483648"'],
      ['a version too large for the database to compare', '"9999999999"'],
    ])('refuses %s', async (_name, header) => {
      const response = await edit().set(IF_MATCH_HEADER, header).expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.validationFailed);
      expect(problem.errors).toEqual([
        { path: IF_MATCH_HEADER, in: 'header', code: 'invalid_format' },
      ]);
    });
  });

  describe('caching', () => {
    it('forbids it by default, also for an error', async () => {
      const byDefault = await api.http.get(`/api/v1/samples/${KNOWN_ID}`).expect(200);
      const failed = await api.http.get('/api/v1/samples/crash').expect(500);

      expect(byDefault.headers['cache-control']).toBe('no-store');
      expect(failed.headers['cache-control']).toBe('no-store');
    });

    it('adds no ETag by default, and answers a conditional request in full', async () => {
      const first = await api.http.get(`/api/v1/samples/${KNOWN_ID}`).expect(200);
      const again = await api.http
        .get(`/api/v1/samples/${KNOWN_ID}`)
        .set('If-None-Match', tagExpressWouldAdd(first.text))
        .expect(200);

      expect(first.headers['etag']).toBeUndefined();
      expect(again.headers['etag']).toBeUndefined();
      expect(again.body).toEqual(first.body);
    });

    it('lets a route that opted in be kept, and names what its answer depends on', async () => {
      const response = await api.http.get('/api/v1/samples/cacheable').expect(200);

      expect(response.headers['cache-control']).toBe('public, max-age=60');
      expect(response.headers['etag']).toMatch(/^"[\w-]{43}"$/);
      expect(response.headers['vary']).toBe('X-Locale, Cookie, Accept-Language');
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

    it('answers an unknown path under the prefix with a problem that names the whole path', async () => {
      const response = await api.http.get('/api/v1/nothing-here?token=abc').expect(404);

      expect(problemSchema.parse(response.body)).toMatchObject({
        code: PROBLEM_CODES.notFound,
        // Without the query string, which can carry what should not be repeated.
        instance: '/api/v1/nothing-here',
      });
    });

    it('answers a path outside the prefix with a problem, not an HTML page', async () => {
      const response = await api.http.get('/nothing-here').expect(404);

      expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
      expect(problemSchema.parse(response.body)).toMatchObject({
        code: PROBLEM_CODES.notFound,
        instance: '/nothing-here',
      });
    });

    it('answers a method the route does not have with a problem', async () => {
      const response = await api.http.delete('/api/v1/samples').expect(404);

      expect(problemSchema.parse(response.body)).toMatchObject({
        code: PROBLEM_CODES.notFound,
        instance: '/api/v1/samples',
      });
    });
  });

  describe('request ids', () => {
    it('gives every response an id and repeats it in a problem', async () => {
      const response = await api.http.get('/api/v1/nothing-here').expect(404);

      const id = response.headers[REQUEST_ID_HEADER.toLowerCase()];
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(problemSchema.parse(response.body).requestId).toBe(id);
    });

    it('keeps an id set by a proxy in front of the API', async () => {
      const response = await api.http
        .get('/api/v1/samples/cacheable')
        .set(REQUEST_ID_HEADER, 'proxy-7f3a9c21')
        .expect(200);

      expect(response.headers[REQUEST_ID_HEADER.toLowerCase()]).toBe('proxy-7f3a9c21');
    });

    it('replaces an id that could not be one', async () => {
      const response = await api.http
        .get('/api/v1/samples/cacheable')
        .set(REQUEST_ID_HEADER, '<script>alert(1)</script>')
        .expect(200);

      expect(response.headers[REQUEST_ID_HEADER.toLowerCase()]).toMatch(/^[0-9a-f-]{36}$/);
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
    });

    it('counts every route against one limit for the address', async () => {
      const remaining = async (path: string) =>
        Number((await api.http.get(path).expect(200)).headers['x-ratelimit-remaining']);

      const afterOneRoute = await remaining('/api/v1/config');

      expect(afterOneRoute).toBeGreaterThan(0);
      expect(await remaining('/api/v1/samples/locale')).toBe(afterOneRoute - 1);
      expect(await remaining('/api/v1/config')).toBe(afterOneRoute - 2);
    });

    it('counts a route with a limit of its own apart from the others', async () => {
      await api.http.get('/api/v1/samples/limited').expect(429);

      await api.http.get('/api/v1/config').expect(200);
    });
  });
});

describe('the client address behind proxies', () => {
  it('ignores X-Forwarded-For unless a proxy is trusted', async () => {
    const api = await startTestApp({ controllers: [SamplesController] });
    try {
      // Each request claims a new address; all of them count against the real one.
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.1')
        .expect(200);
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.2')
        .expect(200);
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.3')
        .expect(429);
    } finally {
      await api.close();
    }
  });

  it('believes as many proxies as TRUST_PROXY says', async () => {
    const api = await startTestApp({
      controllers: [SamplesController],
      env: { TRUST_PROXY: '1' },
    });
    try {
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.1')
        .expect(200);
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.1')
        .expect(200);
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.1')
        .expect(429);
      // Another client behind the same proxy has its own allowance.
      await api.http
        .get('/api/v1/samples/limited')
        .set('X-Forwarded-For', '203.0.113.2')
        .expect(200);
    } finally {
      await api.close();
    }
  });
});
