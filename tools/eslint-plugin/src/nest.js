// @ts-check
import { bannedImports } from './banned-imports.js';

// How the API uses NestJS: what it leaves unused of the framework, and what it
// uses in its place. Each rule says where it applies; `eslint.config.js`
// switches it on for exactly those files.

/**
 * Looks a name up in a table of advice. Only the table's own names count:
 * `constructor` is not one of them.
 * @param {Readonly<Record<string, string>>} table
 * @returns {(name: string) => string | undefined}
 */
const adviceIn = (table) => (name) => (Object.hasOwn(table, name) ? table[name] : undefined);

const NO_DECORATOR_YET =
  'No decorator checks this value yet: add one in platform/ that validates it, and use that.';
const TAKE_EACH_VALUE =
  'Take each value the handler needs through a decorator that validates it (platform/http/validation.js).';
const RETURN_THE_VALUE =
  'Return the value and declare it with @Returns, @Creates or @ReturnsNothing (platform/http/response.js). The native response switches off the interceptors, and with them the response contract and the cache headers.';

/** @type {Readonly<Record<string, string>>} */
const RAW_INPUT = {
  Body: 'Use @ValidBody(schema) from platform/http/validation.js, or the `body` of a resource() row: the handler then receives a value that passed its contract.',
  Query:
    'Use @ValidQuery(schema) from platform/http/validation.js, or the `query` of a resource() row: the handler then receives a value that passed its contract.',
  Param:
    'Use @IdParam() or @SlugParam() from platform/http/validation.js, or a resource() row, which passes the parameters of its path to the handler.',
  Headers:
    'Use the decorator that validates the header, such as @IfMatch(), @IdempotencyKey() or @RequestLocale(); for another header, add one in platform/http/ next to them.',
  Req: TAKE_EACH_VALUE,
  Request: TAKE_EACH_VALUE,
  Res: RETURN_THE_VALUE,
  Response: RETURN_THE_VALUE,
  Next: RETURN_THE_VALUE,
  RawBody: NO_DECORATOR_YET,
  Ip: NO_DECORATOR_YET,
  HostParam: NO_DECORATOR_YET,
  Session: NO_DECORATOR_YET,
  UploadedFile: NO_DECORATOR_YET,
  UploadedFiles: NO_DECORATOR_YET,
};

/**
 * In controllers and in `modules/`: what a client sent reaches a handler only
 * through a decorator that validates it.
 */
export const validatedInput = bannedImports({
  description: 'Require request input to pass through the validated decorators',
  bans: { '@nestjs/common': adviceIn(RAW_INPUT) },
});

const ONE_METHOD = 'A route answers GET, POST, PATCH or DELETE.';
const JSON_ONLY = 'The API answers with JSON and nothing else.';

/** @type {Readonly<Record<string, string>>} */
const UNDECLARED_ROUTE = {
  Put: 'Use @Patch, or the Update row of resource(): an edit sends only the fields that change.',
  All: ONE_METHOD,
  Head: ONE_METHOD,
  Options: ONE_METHOD,
  Search: ONE_METHOD,
  Propfind: ONE_METHOD,
  Proppatch: ONE_METHOD,
  Mkcol: ONE_METHOD,
  Copy: ONE_METHOD,
  Move: ONE_METHOD,
  Lock: ONE_METHOD,
  Unlock: ONE_METHOD,
  RequestMapping: `Use @Get, @Post, @Patch or @Delete, which name the method. ${ONE_METHOD}`,
  Sse: JSON_ONLY,
  HttpCode:
    'The status comes from the response decorator: @Returns(schema) answers 200, @Creates(schema) 201 and @ReturnsNothing() 204 (platform/http/response.js).',
  Header:
    'Headers come from what the route declares: @Creates adds Location, @Versioned() the ETag, @PublicCache() the cache headers. For another header, add a decorator in platform/http/ that also describes it.',
  Redirect: JSON_ONLY,
  Render: JSON_ONLY,
};

/**
 * In `modules/`: the method, status and headers of a route are the ones its
 * contract declares, so that the API description cannot say otherwise.
 */
export const declaredRoutes = bannedImports({
  description: 'Require the status and headers of a route to come from its declared contract',
  bans: { '@nestjs/common': adviceIn(UNDECLARED_ROUTE) },
});

/**
 * Outside `platform/http`: an error is answered as a problem, so the
 * framework's own exceptions are not thrown.
 */
export const problemErrors = bannedImports({
  description: 'Require errors to be thrown as ProblemException',
  allowTypes: true,
  bans: {
    '@nestjs/common': (name) =>
      name.endsWith('Exception')
        ? 'Throw `new ProblemException(status, code)` from platform/http/problem.js: the code is what the web app translates, and no other body is ever sent for an error.'
        : undefined,
  },
});

const SINGLETON =
  'Providers are singletons: one that is built per request makes everything that depends on it be built per request too. Keep what belongs to one request in the nestjs-cls context (ClsService), or pass it as an argument.';

/** In the API: no provider is built per request or per consumer. */
export const singletonProviders = bannedImports({
  description: 'Forbid request-scoped and transient providers',
  bans: {
    '@nestjs/common': (name) => (name === 'Scope' ? SINGLETON : undefined),
    '@nestjs/core': (name) => (name === 'REQUEST' || name === 'INQUIRER' ? SINGLETON : undefined),
  },
});

/** In the API: a dependency cycle is removed, not patched over. */
export const noForwardRef = bannedImports({
  description: 'Forbid forwardRef',
  bans: {
    '@nestjs/common': (name) =>
      name === 'forwardRef'
        ? 'It hides a dependency cycle. Modules depend on each other in one direction (tools/eslint-plugin/src/architecture.js): move what both sides need into the lower one, or have the higher one call the lower.'
        : undefined,
  },
});

/** Outside `platform/`: a module says what it uses by importing it. */
export const noGlobalModules = bannedImports({
  description: 'Forbid @Global() outside platform/',
  bans: {
    '@nestjs/common': (name) =>
      name === 'Global'
        ? 'Only platform/ provides something to every module. Export the provider from its module, and import that module where it is used.'
        : undefined,
  },
});

const ZOD = 'Requests and responses are checked with the Zod contracts of @el-marchi/contracts';

/**
 * Parts of the framework that only work with class-validator and class-transformer.
 * @type {Readonly<Record<string, string>>}
 */
const CLASS_BASED = {
  ValidationPipe: `${ZOD}, through @ValidBody and @ValidQuery.`,
  ParseArrayPipe: `${ZOD}, through @ValidBody and @ValidQuery.`,
  ClassSerializerInterceptor: `${ZOD}; @Returns removes what a response contract does not list.`,
  SerializeOptions: `${ZOD}; @Returns removes what a response contract does not list.`,
};

/** In the API: one library for each job. */
export const bannedPackages = bannedImports({
  description: 'Forbid the packages this project has replaced, and what is built on them',
  bans: {
    '@nestjs/common': adviceIn(CLASS_BASED),
    'class-validator': `${ZOD}, through @ValidBody and @ValidQuery.`,
    'class-transformer': `${ZOD}; @Returns removes what a response contract does not list.`,
    '@nestjs/swagger':
      'The API description is generated from the route contracts (platform/http/contract.js): declare the route with resource(), @Operation, @Returns and @Problems.',
    '@nestjs/config':
      'Inject the validated configuration with @InjectConfig() from platform/config/config.js.',
    '@nestjs/mapped-types':
      'Derive one Zod contract from another with .pick(), .omit(), .partial() or .extend().',
    compression:
      'Responses are compressed by the reverse proxy; doing it here costs the event loop.',
  },
});
