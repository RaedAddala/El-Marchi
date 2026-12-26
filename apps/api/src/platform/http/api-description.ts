import { PROBLEM_CONTENT_TYPE, problemSchema, REQUEST_ID_HEADER } from '@el-marchi/contracts';
import type { INestApplicationContext } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import {
  routeContractOf,
  tagOf,
  type ParameterContract,
  type ResponseContract,
  type RouteContract,
  type TagContract,
} from './contract.js';
import { SchemaComponents, type Direction, type JsonSchema } from './openapi-schema.js';
import { listRoutes, type ApiRoute, type RouteMethod } from './routes.js';

export const API_TITLE = 'El-Marchi API';

/**
 * Version of the description, raised by hand with the change that needs it:
 * the minor number when something is added, the patch number when something
 * is corrected. The major number is the newest version in the paths.
 */
export const API_VERSION = '1.0.0';

const API_SUMMARY = [
  'The HTTP API of an El-Marchi store.',
  `Errors are RFC 9457 problems, sent as \`${PROBLEM_CONTENT_TYPE}\`. Clients act on \`code\`, never on \`title\` or \`detail\`. Every response carries the id of its request in \`${REQUEST_ID_HEADER}\`.`,
  'A response may gain fields without a new version: ignore the ones you do not know.',
].join('\n\n');

/** Every route can answer this, because every route is rate limited. */
const TOO_MANY_REQUESTS = 429;

/** A verb, then what it acts on: `listProducts`, `getProduct`. */
const OPERATION_ID = /^[a-z]+(?:[A-Z][a-z0-9]*)+$/;

/**
 * What the first word of an operation id promises about its route, as in the
 * resource template. Any other verb is an action or a write of its own kind,
 * and so a POST.
 */
const VERBS: Readonly<Record<string, { method: RouteMethod; status?: number }>> = {
  list: { method: 'get' },
  get: { method: 'get' },
  create: { method: 'post', status: 201 },
  update: { method: 'patch' },
  delete: { method: 'delete' },
};

const VERB_RULE =
  '"list" and "get" name a GET, "create" a POST that answers 201, "update" a PATCH, ' +
  '"delete" a DELETE, and any other verb a POST';

interface Reference {
  $ref: string;
}

interface Parameter {
  name: string;
  in: 'path' | 'query' | 'header';
  required: boolean;
  description?: string;
  schema: JsonSchema;
}

interface Header {
  description: string;
  schema: JsonSchema;
}

interface ResponseDescription {
  description: string;
  headers?: Record<string, Reference>;
  content?: Record<string, { schema: JsonSchema }>;
}

interface Operation {
  tags: string[];
  operationId: string;
  summary: string;
  parameters?: (Parameter | Reference)[];
  requestBody?: { required: true; content: Record<string, { schema: JsonSchema }> };
  responses: Record<string, ResponseDescription | Reference>;
}

/** An OpenAPI 3.1 document: the API as its routes declare it. */
export interface ApiDescription {
  openapi: string;
  info: {
    title: string;
    version: string;
    description: string;
    license: { name: string; identifier: string };
  };
  servers: { url: string }[];
  tags: TagContract[];
  paths: Record<string, Partial<Record<RouteMethod, Operation>>>;
  components: {
    schemas: Record<string, JsonSchema>;
    parameters?: Record<string, Parameter>;
    headers?: Record<string, Header>;
    responses: Record<string, ResponseDescription>;
  };
}

/** The routes cannot be described as they are; the message says what to change in each. */
export class ApiDescriptionError extends Error {
  override readonly name = 'ApiDescriptionError';

  constructor(readonly issues: readonly string[]) {
    super(['The API cannot be described:', ...issues.map((issue) => `- ${issue}`)].join('\n'));
  }
}

/** Parts of the description that many routes use: each is written once and referred to. */
class Shared<Part> {
  private readonly parts = new Map<string, Part>();

  constructor(private readonly section: string) {}

  use(name: string, part: Part): Reference {
    const known = this.parts.get(name);
    if (known !== undefined && !isDeepStrictEqual(known, part)) {
      throw new Error(`Two different ${this.section} are named "${name}".`);
    }
    this.parts.set(name, part);
    return { $ref: `#/components/${this.section}/${name}` };
  }

  all(): Record<string, Part> | undefined {
    if (this.parts.size === 0) return undefined;
    return Object.fromEntries([...this.parts].sort(([a], [b]) => (a < b ? -1 : 1)));
  }
}

const HEADERS = {
  Location: {
    description: 'Path of the resource that was created.',
    schema: { type: 'string', format: 'uri-reference' },
  },
  ETag: {
    description:
      'Identifies this exact answer. Send it in `If-None-Match` to ask whether it changed.',
    schema: { type: 'string' },
  },
  VersionTag: {
    description:
      'The version of the record, as an entity tag. Send it in `If-Match` with the next edit of the record, or in `If-None-Match` to ask whether it changed.',
    schema: { type: 'string' },
  },
  RetryAfter: {
    description: 'Seconds to wait before trying again.',
    schema: { type: 'integer', minimum: 0 },
  },
  RequestId: {
    description:
      'Id of the request, also `requestId` in the body. Quote it when reporting the error.',
    schema: { type: 'string' },
  },
} as const satisfies Record<string, Header>;

const IF_NONE_MATCH: Parameter = {
  name: 'If-None-Match',
  in: 'header',
  required: false,
  description:
    'The `ETag` of the copy the client holds. If it is still current, the answer is 304.',
  schema: { type: 'string' },
};

function isReference(schema: JsonSchema): schema is JsonSchema & Reference {
  return typeof schema.$ref === 'string';
}

/** `Too Many Requests` becomes `TooManyRequests`. */
function statusName(status: number): string {
  return (STATUS_CODES[status] ?? `Status${status}`).replace(/[^a-z0-9]/gi, '');
}

class Describer {
  private readonly schemas = new SchemaComponents();
  private readonly parameters = new Shared<Parameter>('parameters');
  private readonly headers = new Shared<Header>('headers');
  private readonly responses = new Shared<ResponseDescription>('responses');
  private readonly tags = new Shared<TagContract>('tags');
  private readonly operationIds = new Map<string, string>();

  describe(routes: readonly ApiRoute[]): ApiDescription {
    const paths: ApiDescription['paths'] = {};
    const issues: string[] = [];

    for (const route of routes) {
      const where = `${route.name} (${route.method.toUpperCase()} ${route.path})`;
      try {
        const operation = this.operation(route);
        const operations = paths[route.path] ?? {};
        operations[route.method] = operation;
        paths[route.path] = operations;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        issues.push(`${where}: ${reason}`);
        continue;
      }
      // A route that can be described is then held to the resource template.
      for (const broken of templateIssues(route)) issues.push(`${where}: ${broken}`);
    }

    const newest = Math.max(...routes.map((route) => Number(route.version)));
    if (routes.length > 0 && newest !== Number(API_VERSION.split('.')[0])) {
      issues.push(
        `API_VERSION is ${API_VERSION}, but the newest version in the paths is ${newest}.`,
      );
    }
    if (issues.length > 0) throw new ApiDescriptionError(issues);

    const anyError = this.problemResponse('Any other error.');
    return {
      openapi: '3.1.1',
      info: {
        title: API_TITLE,
        version: API_VERSION,
        description: API_SUMMARY,
        license: { name: 'Apache-2.0', identifier: 'Apache-2.0' },
      },
      // Relative: the API is served by the origin the description came from.
      servers: [{ url: '/' }],
      tags: Object.values(this.tags.all() ?? {}),
      paths,
      components: {
        schemas: this.schemas.all(),
        ...this.optional('parameters', this.parameters.all()),
        ...this.optional('headers', this.headers.all()),
        responses: { ...this.responses.all(), UnexpectedError: anyError },
      },
    };
  }

  private optional<Name extends string, Part>(
    name: Name,
    parts: Part | undefined,
  ): Partial<Record<Name, Part>> {
    return parts === undefined ? {} : ({ [name]: parts } as Record<Name, Part>);
  }

  private operation(route: ApiRoute): Operation {
    const contract = routeContractOf(route.handler);
    const tag = tagOf(route.controller);
    if (!tag) throw new Error(`${route.controller.name} has no @Tag.`);
    if (contract.operationId === undefined || contract.summary === undefined) {
      throw new Error('it has no @Operation.');
    }
    if (!OPERATION_ID.test(contract.operationId)) {
      throw new Error(
        `its operation id "${contract.operationId}" is not a verb followed by what it acts on, as in "listProducts".`,
      );
    }
    const sameId = this.operationIds.get(contract.operationId);
    if (sameId !== undefined) {
      throw new Error(`its operation id "${contract.operationId}" is also that of ${sameId}.`);
    }
    this.operationIds.set(contract.operationId, route.name);
    this.tags.use(tag.name, tag);

    const parameters = this.parametersOf(route, contract);
    return {
      tags: [tag.name],
      operationId: contract.operationId,
      summary: contract.summary,
      ...(parameters.length > 0 && { parameters }),
      ...(contract.body && {
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: this.named(contract.body, 'input', 'request body') },
          },
        },
      }),
      responses: this.responsesOf(route, contract),
    };
  }

  /** A contract that stands on its own in the description has to have a name. */
  private named(
    schema: NonNullable<RouteContract['body']>,
    direction: Direction,
    what: string,
  ): JsonSchema {
    const described = this.schemas.describe(schema, direction);
    if (!isReference(described)) {
      throw new Error(`the contract of its ${what} has no name: add .meta({ id: 'Name' }) to it.`);
    }
    return described;
  }

  private parametersOf(route: ApiRoute, contract: RouteContract): (Parameter | Reference)[] {
    const inPath = [...route.path.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '');
    const declared = contract.parameters.filter((parameter) => parameter.in === 'path');
    for (const name of inPath) {
      if (!declared.some((parameter) => parameter.name === name)) {
        throw new Error(`its path parameter "${name}" is not described: read it with @IdParam.`);
      }
    }
    for (const { name } of declared) {
      if (!inPath.includes(name)) throw new Error(`it reads "${name}", which its path lacks.`);
    }

    const headers = contract.parameters
      .filter((parameter) => parameter.in === 'header')
      .sort((a, b) => (a.name < b.name ? -1 : 1));
    return [
      ...inPath.map((name) => declared.find((parameter) => parameter.name === name)),
      ...headers,
    ]
      .filter((parameter) => parameter !== undefined)
      .map((parameter) => this.parameter(parameter))
      .concat(
        answersNotModified(route, contract)
          ? [this.parameters.use('IfNoneMatch', IF_NONE_MATCH)]
          : [],
      )
      .concat(contract.query ? this.queryParameters(contract.query) : []);
  }

  private parameter(contract: ParameterContract): Parameter | Reference {
    if (contract.description === undefined) {
      throw new Error(`its ${contract.in} parameter "${contract.name}" has no description.`);
    }
    const parameter: Parameter = {
      name: contract.name,
      in: contract.in,
      required: contract.required,
      description: contract.description,
      schema: this.schemas.describe(contract.schema, 'input'),
    };
    return contract.component === undefined
      ? parameter
      : this.parameters.use(contract.component, parameter);
  }

  /** One parameter for each field of the query contract. */
  private queryParameters(schema: NonNullable<RouteContract['query']>): Parameter[] {
    const described = this.schemas.describe(schema, 'input');
    if (described.type !== 'object' || described.properties === undefined) {
      throw new Error('the contract of its query is not a plain object without a name.');
    }
    return Object.entries(described.properties).map(([name, property]) => {
      // What the contract says about the field is said about the parameter.
      const { description, ...schema } = property as JsonSchema;
      if (description === undefined) {
        throw new Error(
          `the field "${name}" of its query has no description: add .describe('...') to it in the contract.`,
        );
      }
      return {
        name,
        in: 'query',
        required: described.required?.includes(name) ?? false,
        description,
        schema,
      };
    });
  }

  private responsesOf(route: ApiRoute, contract: RouteContract): Operation['responses'] {
    const declared = contract.response;
    if (!declared) {
      throw new Error('it declares no response: add @Returns, @Creates or @ReturnsNothing.');
    }
    if (declared.schema && declared.status === 204) {
      throw new Error(
        'it answers 204 and declares a body, but a 204 is sent without a body: use @ReturnsNothing(), or another status.',
      );
    }
    if (contract.cache && (route.method !== 'get' || !declared.schema)) {
      throw new Error('@PublicCache is for a GET that answers with a body.');
    }
    if (contract.versioned && contract.cache) {
      throw new Error(
        'it is versioned and has @PublicCache, which would each write the ETag: choose one.',
      );
    }
    if (contract.versioned && !this.hasVersion(declared.schema)) {
      throw new Error(
        'it is versioned, but the contract of its response has no integer "version" to send as the ETag.',
      );
    }

    // The tag is the version of the record, or else a digest of the answer.
    const tag = (): Reference =>
      contract.versioned
        ? this.headers.use('VersionTag', HEADERS.VersionTag)
        : this.headers.use('ETag', HEADERS.ETag);
    const tagged = contract.versioned === true || contract.cache !== undefined;
    const headers = {
      ...(declared.location && { Location: this.headers.use('Location', HEADERS.Location) }),
      ...(tagged && { ETag: tag() }),
    };
    const success: ResponseDescription = {
      description: STATUS_CODES[declared.status] ?? 'Success',
      ...(Object.keys(headers).length > 0 && { headers }),
      ...(declared.schema && {
        content: {
          'application/json': { schema: this.named(declared.schema, 'output', 'response') },
        },
      }),
    };

    const responses: Operation['responses'] = { [declared.status]: success };
    if (answersNotModified(route, contract)) {
      responses['304'] = {
        description: 'Not Modified: the copy named in `If-None-Match` is still current.',
        headers: { ETag: tag() },
      };
    }
    const problems = [...new Set([...contract.problems, TOO_MANY_REQUESTS])].sort((a, b) => a - b);
    for (const status of problems) {
      responses[status] = this.responses.use(
        statusName(status),
        this.problemResponse(STATUS_CODES[status] ?? 'Error', status),
      );
    }
    responses['default'] = { $ref: '#/components/responses/UnexpectedError' };
    return responses;
  }

  /** Whether a response contract is an object with a whole-number `version`. */
  private hasVersion(schema: ResponseContract['schema']): boolean {
    if (!schema) return false;
    const reference = this.schemas.describe(schema, 'output');
    const described = isReference(reference)
      ? this.schemas.all()[reference.$ref.slice(reference.$ref.lastIndexOf('/') + 1)]
      : reference;
    const version = described?.properties?.['version'];
    return typeof version === 'object' && version.type === 'integer';
  }

  private problemResponse(description: string, status?: number): ResponseDescription {
    return {
      description,
      headers: {
        [REQUEST_ID_HEADER]: this.headers.use('RequestId', HEADERS.RequestId),
        ...(status === TOO_MANY_REQUESTS && {
          'Retry-After': this.headers.use('RetryAfter', HEADERS.RetryAfter),
        }),
      },
      content: {
        [PROBLEM_CONTENT_TYPE]: { schema: this.schemas.describe(problemSchema, 'output') },
      },
    };
  }
}

/**
 * Whether a GET can be answered 304: when its answer carries an `ETag`, the
 * server compares it with the `If-None-Match` of the request.
 */
function answersNotModified(route: ApiRoute, contract: RouteContract): boolean {
  return contract.cache !== undefined || (contract.versioned === true && route.method === 'get');
}

/**
 * The rules of the resource template that hold for every route, whether a row
 * of `resource()` made it or it was written by hand. Each broken rule is named.
 */
function templateIssues(route: ApiRoute): string[] {
  const contract = routeContractOf(route.handler);
  // A route gets here once it could be described, and one that declares no response cannot.
  if (!contract.response) return [];
  const id = contract.operationId ?? '';
  const { status } = contract.response;
  const method = route.method.toUpperCase();
  const issues: string[] = [];

  if (route.method === 'put') {
    issues.push(
      'it answers PUT, which this API does not use: an edit is a PATCH that changes only the fields sent.',
    );
  } else {
    const verb = /^[a-z]+/.exec(id)?.[0] ?? '';
    // `Object.hasOwn`: "constructor" and "toString" are words too, and every object has them.
    const promised = (Object.hasOwn(VERBS, verb) ? VERBS[verb] : undefined) ?? { method: 'post' };
    if (promised.method !== route.method) {
      issues.push(
        `its operation id "${id}" starts with "${verb}", which names a ${promised.method.toUpperCase()}, but the route is a ${method}: ${VERB_RULE}.`,
      );
    } else if (promised.status !== undefined && promised.status !== status) {
      issues.push(
        `its operation id "${id}" starts with "${verb}", which answers ${promised.status}, but the route answers ${status}: ${VERB_RULE}.`,
      );
    }
  }

  if (route.method === 'delete' && status !== 204) {
    issues.push(`a DELETE answers 204 with no body, not ${status}: use @ReturnsNothing().`);
  }
  if (route.path.includes('{') && !contract.problems.includes(404)) {
    issues.push(
      'its path has a parameter, so what the path names may not exist: declare the 404 with @Problems(404).',
    );
  }
  return issues;
}

/**
 * Describes the API as an OpenAPI document, from what its routes declare with
 * the decorators of this folder. A route that leaves out something the
 * description needs makes this throw an {@link ApiDescriptionError} that names
 * it. The result depends on the code alone, never on the environment.
 */
export function describeApi(app: INestApplicationContext): ApiDescription {
  return new Describer().describe(listRoutes(app));
}
