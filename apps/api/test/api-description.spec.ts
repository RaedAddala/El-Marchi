import {
  IDEMPOTENCY_KEY_HEADER,
  MAX_IDEMPOTENCY_KEY_LENGTH,
  MAX_PAGE,
  MAX_PAGE_SIZE,
  MAX_SLUG_LENGTH,
} from '@el-marchi/contracts';
import type { Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API_VERSION,
  ApiDescriptionError,
  describeApi,
  type ApiDescription,
} from '../src/platform/http/api-description.js';
import { listRoutes } from '../src/platform/http/routes.js';
import { startTestApp, type TestApp } from './support/app.js';
import { byCodeUnit } from './support/order.js';
import {
  IncompleteController,
  IrregularController,
  SAMPLE_CONTROLLERS,
  SamplesController,
  UndescribedController,
} from './support/samples.js';

type Operation = NonNullable<ApiDescription['paths'][string]['get']>;

const PROBLEM = { $ref: '#/components/schemas/Problem' };

const DRAFTS = 'sample-drafts';
const NOTES = 'sample-drafts/{sampleDraftId}/notes';

/** The statuses of a route: its own, then the two every route can answer. */
const answers = (...own: string[]): string[] => [...own, '429', 'default'];

function operationsOf(description: ApiDescription): Operation[] {
  return Object.values(description.paths).flatMap((path) => Object.values(path));
}

/** A route as Express keeps it; its typings leave out which methods it answers. */
interface ServedRoute {
  path: string;
  methods: Record<string, boolean>;
}

/** What Express was really told to serve under the versioned prefix, as `GET /api/v1/x/:id`. */
function servedRoutes(api: TestApp): string[] {
  const express: Express = api.app.getHttpAdapter().getInstance();
  return express.router.stack
    .flatMap((layer) => (layer.route ? [layer.route as unknown as ServedRoute] : []))
    .filter((route) => /^\/api\/v\d+\//.test(route.path) && !route.path.includes('*'))
    .flatMap((route) =>
      Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${route.path}`),
    )
    .sort(byCodeUnit);
}

describe('the description of the real API', () => {
  let api: TestApp;
  let description: ApiDescription;

  beforeAll(async () => {
    api = await startTestApp();
    description = describeApi(api.app);
  });

  afterAll(async () => {
    await api.close();
  });

  it('covers every route the application serves, and no other', () => {
    const described = listRoutes(api.app)
      .map((route) => `${route.method.toUpperCase()} ${route.path.replace(/\{(\w+)\}/g, ':$1')}`)
      .sort(byCodeUnit);

    expect(described).toEqual(servedRoutes(api));
    expect(Object.keys(description.paths)).toEqual(
      expect.arrayContaining(['/api/v1/config', '/api/v1/health']),
    );
  });

  it('gives every route a response contract, a summary and a declared tag', () => {
    const tags = description.tags.map((tag) => tag.name);

    for (const operation of operationsOf(description)) {
      const success = Object.keys(operation.responses).filter((status) => status.startsWith('2'));
      expect(success, operation.operationId).toHaveLength(1);
      expect(operation.summary, operation.operationId).not.toBe('');
      expect(tags, operation.operationId).toEqual(expect.arrayContaining(operation.tags));
    }
    for (const tag of description.tags) expect(tag.description, tag.name).not.toBe('');
  });

  it('gives every route an operation id of its own: a verb, then what it acts on', () => {
    const ids = operationsOf(description).map((operation) => operation.operationId);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(?:[A-Z][a-z0-9]*)+$/);
    expect(ids).toEqual(expect.arrayContaining(['getHealth', 'getStoreConfig']));
  });

  it('is an OpenAPI 3.1 document that says what it is and under which licence', () => {
    expect(description.openapi).toBe('3.1.1');
    expect(description.info).toMatchObject({
      title: 'El-Marchi API',
      version: API_VERSION,
      license: { identifier: 'Apache-2.0' },
    });
    expect(description.servers).toEqual([{ url: '/' }]);
  });

  it('has a semantic version whose major number is the newest version in the paths', () => {
    const newest = Math.max(...listRoutes(api.app).map((route) => Number(route.version)));

    expect(API_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Number(API_VERSION.split('.')[0])).toBe(newest);
  });

  it('does not depend on the environment', async () => {
    const other = await startTestApp({
      env: {
        STORE_NAME: 'Another Store',
        STORE_CURRENCY: 'USD',
        STORE_LOCALES: 'en',
        STORE_DEFAULT_LOCALE: 'en',
        SMTP_URL: 'smtp://mail.example:587',
        MAIL_FROM: 'store@example.com',
      },
    });
    try {
      expect(describeApi(other.app)).toEqual(description);
    } finally {
      await other.close();
    }
  });
});

describe('how routes are described, seen through sample routes', () => {
  let api: TestApp;
  let description: ApiDescription;

  /** An operation by its path below `/api/v1`; a path that starts with `/` is below `/samples`. */
  const operation = (method: 'get' | 'post' | 'patch' | 'delete', path: string): Operation => {
    const below = path === '' || path.startsWith('/') ? `samples${path}` : path;
    const full = `/api/v1/${below}`;
    const found = description.paths[full]?.[method];
    if (!found) throw new Error(`No ${method} ${full} in the description`);
    return found;
  };

  /** The parameters of an operation, each written out where it is only referred to. */
  const parametersOf = (found: Operation) =>
    (found.parameters ?? []).map((parameter) =>
      '$ref' in parameter
        ? description.components.parameters?.[parameter.$ref.split('/').at(-1) ?? '']
        : parameter,
    );

  beforeAll(async () => {
    api = await startTestApp({ controllers: SAMPLE_CONTROLLERS });
    description = describeApi(api.app);
  });

  afterAll(async () => {
    await api.close();
  });

  it('covers every route the application serves, and no other', () => {
    const described = listRoutes(api.app)
      .map((route) => `${route.method.toUpperCase()} ${route.path.replace(/\{(\w+)\}/g, ':$1')}`)
      .sort(byCodeUnit);

    expect(described).toEqual(servedRoutes(api));
  });

  it('writes the methods of a path in one order: GET, POST, PATCH, DELETE', () => {
    const order = ['get', 'post', 'patch', 'delete'];
    const sorted = (methods: string[]) =>
      [...methods].sort((a, b) => order.indexOf(a) - order.indexOf(b));

    for (const [path, methods] of Object.entries(description.paths)) {
      expect(Object.keys(methods), path).toEqual(sorted(Object.keys(methods)));
    }
    expect(Object.keys(description.paths['/api/v1/sample-drafts/{id}'] ?? {})).toEqual([
      'get',
      'patch',
      'delete',
    ]);
    expect(Object.keys(description.paths['/api/v1/samples'] ?? {})).toEqual(['get', 'post']);
  });

  describe('contracts', () => {
    it('refers to the contract of a request body by its name', () => {
      expect(operation('post', '').requestBody).toEqual({
        required: true,
        content: {
          'application/json': { schema: { $ref: '#/components/schemas/CreateSample' } },
        },
      });
    });

    it('describes a request contract as what may be sent', () => {
      expect(description.components.schemas['CreateSample']).toEqual({
        type: 'object',
        properties: {
          key: { type: 'string', minLength: 3, maxLength: 20 },
          value: { type: 'string', minLength: 1 },
          quantity: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, default: 1 },
        },
        // A field with a default may be left out.
        required: ['key', 'value'],
      });
    });

    it('refers to the contract of a response by its name', () => {
      expect(operation('get', '/{id}').responses['200']).toEqual({
        description: 'OK',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Sample' } } },
      });
    });

    it('names a list after its items and refers to them', () => {
      expect(operation('get', '').responses['200']).toMatchObject({
        content: {
          'application/json': { schema: { $ref: '#/components/schemas/SampleSummaryPage' } },
        },
      });
      expect(description.components.schemas['SampleSummaryPage']).toMatchObject({
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/SampleSummary' } },
        },
        required: ['items', 'total', 'page', 'pageSize'],
      });
    });

    it('leaves every response open to fields added later', () => {
      const closed = Object.entries(description.components.schemas)
        .filter(([, schema]) => JSON.stringify(schema).includes('"additionalProperties":false'))
        .map(([name]) => name);

      expect(closed).toEqual([]);
    });

    it('lists only contracts that a route uses', () => {
      const text = JSON.stringify(description.paths) + JSON.stringify(description.components);
      const unused = Object.keys(description.components.schemas).filter(
        (name) => !text.includes(`"#/components/schemas/${name}"`),
      );

      expect(unused).toEqual([]);
    });
  });

  describe('parameters', () => {
    it('describes an id in the path as a UUID, without the expression that checks it', () => {
      expect(operation('get', '/{id}').parameters).toEqual([
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'The id of the sample.',
          schema: { type: 'string', format: 'uuid' },
        },
      ]);
    });

    it('describes a slug in the path, with the expression that checks it', () => {
      expect(operation('get', 'sample-drafts/by-slug/{slug}').parameters).toEqual([
        {
          name: 'slug',
          in: 'path',
          required: true,
          description: 'The slug of the sample draft: its readable name in a URL.',
          schema: {
            type: 'string',
            minLength: 1,
            maxLength: MAX_SLUG_LENGTH,
            pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
          },
        },
      ]);
    });

    it('describes the id of the parent of a nested resource, before its own', () => {
      expect(operation('get', 'sample-drafts/{sampleDraftId}/notes/{id}').parameters).toEqual([
        {
          name: 'sampleDraftId',
          in: 'path',
          required: true,
          description: 'The id of the sample draft.',
          schema: { type: 'string', format: 'uuid' },
        },
        {
          name: 'id',
          in: 'path',
          required: true,
          description: 'The id of the sample note.',
          schema: { type: 'string', format: 'uuid' },
        },
      ]);
    });

    it('says what every parameter of every route is for', () => {
      const silent = Object.entries(description.paths).flatMap(([path, methods]) =>
        Object.entries(methods).flatMap(([method, found]) =>
          parametersOf(found)
            .filter((parameter) => !parameter?.description)
            .map((parameter) => `${method} ${path}: ${parameter?.name ?? 'an unknown reference'}`),
        ),
      );

      expect(silent).toEqual([]);
    });

    it('describes each field of a query contract, with the sort fields on offer', () => {
      const parameters = operation('get', '').parameters ?? [];
      const byName = Object.fromEntries(
        parameters.flatMap((parameter) =>
          'name' in parameter ? [[parameter.name, parameter]] : [],
        ),
      );

      expect(Object.keys(byName)).toEqual(['page', 'pageSize', 'sort', 'order', 'q']);
      // What the contract says about a field is said about the parameter, not inside its schema.
      expect(byName['sort']).toEqual({
        name: 'sort',
        in: 'query',
        required: false,
        description: 'The field the list is sorted by.',
        schema: { type: 'string', enum: ['key', 'value'], default: 'key' },
      });
      expect(byName['q']?.description).toBe(
        'Text to search for. Only items that contain it are listed.',
      );
      expect(byName['page']?.schema).toEqual({
        type: 'integer',
        minimum: 1,
        maximum: MAX_PAGE,
        default: 1,
      });
      expect(byName['pageSize']?.schema).toMatchObject({ maximum: MAX_PAGE_SIZE, default: 20 });
    });

    it('describes Idempotency-Key once, as it is checked', () => {
      expect(operation('post', '/payments').parameters).toEqual([
        { $ref: '#/components/parameters/IdempotencyKey' },
      ]);
      expect(description.components.parameters?.['IdempotencyKey']).toMatchObject({
        name: IDEMPOTENCY_KEY_HEADER,
        in: 'header',
        required: true,
        schema: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_IDEMPOTENCY_KEY_LENGTH,
          pattern: '^[\\x21-\\x7E]*$',
        },
      });
    });

    it('describes X-Locale on a route that answers in the language of the request', () => {
      expect(operation('get', '/locale').parameters).toEqual([
        { $ref: '#/components/parameters/Locale' },
      ]);
      expect(description.components.parameters?.['Locale']).toMatchObject({
        name: 'X-Locale',
        in: 'header',
        required: false,
      });
      expect(operation('get', '/wide').parameters).toBeUndefined();
    });

    it('describes If-Match on an edit that must name the version it read', () => {
      expect(operation('patch', '/revision').parameters).toEqual([
        { $ref: '#/components/parameters/IfMatch' },
      ]);
      expect(operation('patch', 'sample-drafts/{id}').parameters).toEqual([
        expect.objectContaining({ name: 'id', in: 'path' }),
        { $ref: '#/components/parameters/IfMatch' },
      ]);
      expect(operation('delete', 'sample-drafts/{id}').parameters).toEqual([
        expect.objectContaining({ name: 'id', in: 'path' }),
        { $ref: '#/components/parameters/IfMatch' },
      ]);
      expect(description.components.parameters?.['IfMatch']).toMatchObject({
        name: 'If-Match',
        in: 'header',
        required: true,
      });
    });
  });

  describe('responses', () => {
    it('says where a created resource is', () => {
      expect(operation('post', '').responses['201']).toMatchObject({
        description: 'Created',
        headers: { Location: { $ref: '#/components/headers/Location' } },
      });
    });

    it('describes a 204 as having no body', () => {
      expect(operation('delete', '/{id}').responses['204']).toEqual({ description: 'No Content' });
    });

    it('describes the validators of a route that opted into caching', () => {
      const cacheable = operation('get', '/cacheable');

      expect(cacheable.responses['200']).toMatchObject({
        headers: { ETag: { $ref: '#/components/headers/ETag' } },
      });
      expect(cacheable.responses['304']).toMatchObject({
        headers: { ETag: { $ref: '#/components/headers/ETag' } },
      });
      expect(cacheable.parameters).toContainEqual({
        $ref: '#/components/parameters/IfNoneMatch',
      });
      expect(operation('get', '/{id}').responses['304']).toBeUndefined();
    });

    it('describes the version a versioned read and edit send, and the 304 of the read', () => {
      const VERSION = { ETag: { $ref: '#/components/headers/VersionTag' } };
      const read = operation('get', 'sample-drafts/{id}');
      const update = operation('patch', 'sample-drafts/{id}');

      expect(read.responses['200']).toMatchObject({ headers: VERSION });
      expect(read.responses['304']).toMatchObject({ headers: VERSION });
      expect(read.parameters).toContainEqual({ $ref: '#/components/parameters/IfNoneMatch' });
      expect(update.responses['200']).toMatchObject({ headers: VERSION });
      expect(update.responses['304']).toBeUndefined();
      expect(operation('get', '/revision').responses['200']).toMatchObject({ headers: VERSION });
      // A read by slug, and a resource without a version, send none.
      expect(operation('get', 'sample-drafts/by-slug/{slug}').responses['200']).not.toHaveProperty(
        'headers',
      );
      expect(description.components.headers?.['VersionTag']?.description).toContain('`If-Match`');
    });

    it.each([
      ['a route that reads nothing', 'get', '/wide', answers('200')],
      ['a route with a body', 'post', '/pairs', answers('201', '400', '422')],
      ['a route with Idempotency-Key', 'post', '/payments', answers('201', '400')],
      ['a route with If-Match', 'patch', '/revision', answers('200', '400', '412', '428')],
      ['the List of a resource', 'get', DRAFTS, answers('200', '400')],
      ['its Create', 'post', DRAFTS, answers('201', '400', '409')],
      ['its Read', 'get', '/{id}', answers('200', '400', '404')],
      ['its ReadBySlug', 'get', `${DRAFTS}/by-slug/{slug}`, answers('200', '400', '404')],
      ['its Update', 'patch', `${NOTES}/{id}`, answers('200', '400', '404', '409')],
      ['its Delete', 'delete', '/{id}', answers('204', '400', '404', '409')],
      ['its Action', 'post', `${DRAFTS}/{id}/publish`, answers('200', '400', '404', '409')],
      ['its versioned Read', 'get', `${DRAFTS}/{id}`, answers('200', '304', '400', '404')],
      [
        'its versioned Update',
        'patch',
        `${DRAFTS}/{id}`,
        answers('200', '400', '404', '409', '412', '428'),
      ],
      [
        'its versioned Delete',
        'delete',
        `${DRAFTS}/{id}`,
        answers('204', '400', '404', '409', '412', '428'),
      ],
      ['the List of a nested resource', 'get', NOTES, answers('200', '400', '404')],
      ['the Create of a nested resource', 'post', NOTES, answers('201', '400', '404', '409')],
    ] as const)('lists the statuses of %s', (_name, method, path, statuses) => {
      expect(Object.keys(operation(method, path).responses)).toEqual(statuses);
    });

    it('describes every error as a problem, with the id of the request', () => {
      const { responses } = description.components;

      expect(operation('get', '/{id}').responses).toMatchObject({
        '400': { $ref: '#/components/responses/BadRequest' },
        '404': { $ref: '#/components/responses/NotFound' },
        '429': { $ref: '#/components/responses/TooManyRequests' },
        default: { $ref: '#/components/responses/UnexpectedError' },
      });
      for (const [name, response] of Object.entries(responses)) {
        expect(response.content, name).toEqual({ 'application/problem+json': { schema: PROBLEM } });
        expect(response.headers, name).toMatchObject({
          'X-Request-Id': { $ref: '#/components/headers/RequestId' },
        });
      }
      expect(responses['TooManyRequests']?.headers).toHaveProperty('Retry-After');
      expect(description.components.schemas['Problem']).toMatchObject({
        type: 'object',
        required: ['type', 'title', 'status', 'code'],
        properties: {
          errors: { type: 'array', items: { $ref: '#/components/schemas/FieldError' } },
        },
      });
    });
  });
});

describe('routes the description refuses', () => {
  let api: TestApp;
  let issues: readonly string[];

  beforeAll(async () => {
    api = await startTestApp({
      controllers: [
        SamplesController,
        IncompleteController,
        IrregularController,
        UndescribedController,
      ],
    });
    let refusal: unknown;
    try {
      describeApi(api.app);
    } catch (error) {
      refusal = error;
    }
    if (!(refusal instanceof ApiDescriptionError)) throw new Error('The API was described.');
    ({ issues } = refusal);
  });

  afterAll(async () => {
    await api.close();
  });

  const issuesOf = (controller: string) =>
    issues.filter((issue) => issue.startsWith(`${controller}.`));

  it('names each route that cannot be described, and what it lacks', () => {
    expect(issuesOf('IncompleteController')).toEqual([
      expect.stringMatching(/^IncompleteController\.badlyNamed .*operation id "Sample_get"/),
      expect.stringMatching(/^IncompleteController\.bySlug .*path parameter "slug"/),
      expect.stringMatching(/^IncompleteController\.cachedWrite .*@PublicCache is for a GET/),
      expect.stringMatching(/^IncompleteController\.emptyWithBody .*a 204 is sent without a body/),
      expect.stringMatching(/^IncompleteController\.noOperation .*no @Operation/),
      expect.stringMatching(/^IncompleteController\.noResponse .*declares no response/),
      expect.stringMatching(
        /^IncompleteController\.undescribedFilter .*field "colour" of its query has no description/,
      ),
      expect.stringMatching(
        /^IncompleteController\.undescribedHeader .*header parameter "X-Sample" has no description/,
      ),
      expect.stringMatching(/^IncompleteController\.unnamed .*has no name/),
      expect.stringMatching(/^IncompleteController\.versionedCache .*would each write the ETag/),
    ]);
    // Reported on the second of the two routes, in the order of their paths.
    expect(issuesOf('SamplesController')).toEqual([
      expect.stringMatching(/^SamplesController\.read .*"getSample" is also that of Incomplete/),
    ]);
    expect(issuesOf('UndescribedController')).toEqual([
      expect.stringMatching(/^UndescribedController\.bare .*has no @Tag/),
    ]);
  });

  it('names each route that breaks the resource template, and the rule it breaks', () => {
    expect(issuesOf('IrregularController')).toEqual([
      expect.stringMatching(
        /^IrregularController\.archived \(GET \/api\/v1\/irregular\/archived\): .*"archive", which names a POST, but the route is a GET/,
      ),
      expect.stringMatching(
        /^IrregularController\.built \(GET .*"constructor", which names a POST, but the route is a GET/,
      ),
      expect.stringMatching(
        /^IrregularController\.fetched \(POST .*"get", which names a GET, but the route is a POST/,
      ),
      expect.stringMatching(/^IrregularController\.loud \(DELETE .*a DELETE answers 204/),
      expect.stringMatching(
        /^IrregularController\.made \(GET .*"create", which names a POST, but the route is a GET/,
      ),
      expect.stringMatching(
        /^IrregularController\.quiet \(POST .*"create", which answers 201, but the route answers 200/,
      ),
      expect.stringMatching(
        /^IrregularController\.replaced \(PUT .*PUT, which this API does not use/,
      ),
      expect.stringMatching(
        /^IrregularController\.thing \(GET \/api\/v1\/irregular\/things\/\{id\}\): .*declare the 404/,
      ),
    ]);
  });

  it('refuses nothing else', () => {
    expect(issues).toHaveLength(20);
  });
});
