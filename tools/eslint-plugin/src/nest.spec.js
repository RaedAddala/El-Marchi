import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { afterAll, describe, it } from 'vitest';
import {
  bannedPackages,
  declaredRoutes,
  noForwardRef,
  noGlobalModules,
  problemErrors,
  singletonProviders,
  validatedInput,
} from './nest.js';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

/** One failing import per name, each expected to be answered with advice that matches. */
const each = (source, advice) =>
  Object.entries(advice).map(([name, message]) => ({
    code: `import { ${name} } from '${source}';`,
    errors: [{ message }],
  }));

ruleTester.run('validated-input', validatedInput, {
  valid: [
    `import { Controller, Get, Post, Patch, Delete, Injectable } from '@nestjs/common';`,
    `import { Body } from './body.js';`,
    `import * as nest from '@nestjs/common'; nest.constructor; nest.toString();`,
    `import type { Request } from 'express';`,
  ],
  invalid: each('@nestjs/common', {
    Body: /`Body` from @nestjs\/common is not used here\. Use @ValidBody\(schema\)/,
    Query: /@ValidQuery\(schema\)/,
    Param: /@IdParam\(\) or @SlugParam\(\)/,
    Headers: /@IfMatch\(\), @IdempotencyKey\(\) or @RequestLocale\(\)/,
    Req: /a decorator that validates it/,
    // The framework exports each of the two under a second name.
    Request: /a decorator that validates it/,
    Res: /@Returns, @Creates or @ReturnsNothing/,
    Response: /@Returns, @Creates or @ReturnsNothing/,
    Next: /@Returns, @Creates or @ReturnsNothing/,
    RawBody: /add one in platform\//,
    Ip: /add one in platform\//,
    HostParam: /add one in platform\//,
    Session: /add one in platform\//,
    UploadedFile: /add one in platform\//,
    UploadedFiles: /add one in platform\//,
  }),
});

ruleTester.run('declared-routes', declaredRoutes, {
  valid: [
    `import { Controller, Get, Post, Patch, Delete } from '@nestjs/common';`,
    `import { Header } from './header.js';`,
    `import * as nest from '@nestjs/common'; nest.constructor; nest.toString();`,
  ],
  invalid: each('@nestjs/common', {
    Put: /Use @Patch, or the Update row of resource\(\)/,
    All: /GET, POST, PATCH or DELETE/,
    Head: /GET, POST, PATCH or DELETE/,
    Options: /GET, POST, PATCH or DELETE/,
    Search: /GET, POST, PATCH or DELETE/,
    Propfind: /GET, POST, PATCH or DELETE/,
    Proppatch: /GET, POST, PATCH or DELETE/,
    Mkcol: /GET, POST, PATCH or DELETE/,
    Copy: /GET, POST, PATCH or DELETE/,
    Move: /GET, POST, PATCH or DELETE/,
    Lock: /GET, POST, PATCH or DELETE/,
    Unlock: /GET, POST, PATCH or DELETE/,
    RequestMapping: /Use @Get, @Post, @Patch or @Delete/,
    Sse: /answers with JSON and nothing else/,
    HttpCode: /@Returns\(schema\) answers 200, @Creates\(schema\) 201 and @ReturnsNothing\(\) 204/,
    Header: /@Creates adds Location, @Versioned\(\) the ETag, @PublicCache\(\) the cache headers/,
    Redirect: /JSON and nothing else/,
    Render: /JSON and nothing else/,
  }),
});

ruleTester.run('problem-errors', problemErrors, {
  valid: [
    `import { Injectable, type ExceptionFilter } from '@nestjs/common';`,
    `import type { HttpException } from '@nestjs/common';`,
    `import { ProblemException } from '../../platform/http/problem.js';`,
  ],
  invalid: each('@nestjs/common', {
    HttpException: /Throw `new ProblemException\(status, code\)` from platform\/http\/problem\.js/,
    NotFoundException: /ProblemException/,
    BadRequestException: /ProblemException/,
    ForbiddenException: /ProblemException/,
    UnauthorizedException: /ProblemException/,
    ConflictException: /ProblemException/,
    UnprocessableEntityException: /ProblemException/,
    InternalServerErrorException: /ProblemException/,
  }),
});

ruleTester.run('singleton-providers', singletonProviders, {
  valid: [
    `import { Injectable, Inject } from '@nestjs/common';`,
    `import { APP_GUARD, Reflector } from '@nestjs/core';`,
  ],
  invalid: [
    {
      code: `import { Injectable, Scope } from '@nestjs/common'; @Injectable({ scope: Scope.REQUEST }) class Basket {}`,
      errors: [{ message: /Providers are singletons.*nestjs-cls context \(ClsService\)/ }],
    },
    {
      code: `import * as nest from '@nestjs/common'; @nest.Injectable({ scope: nest.Scope.TRANSIENT }) class Basket {}`,
      errors: [{ message: /Providers are singletons/ }],
    },
    ...each('@nestjs/core', {
      REQUEST: /Providers are singletons/,
      INQUIRER: /Providers are singletons/,
    }),
  ],
});

ruleTester.run('no-forward-ref', noForwardRef, {
  valid: [`import { Inject, Module } from '@nestjs/common';`],
  invalid: each('@nestjs/common', {
    forwardRef: /hides a dependency cycle.*tools\/eslint-plugin\/src\/architecture\.js/,
  }),
});

ruleTester.run('no-global-modules', noGlobalModules, {
  valid: [`import { Module } from '@nestjs/common';`],
  invalid: each('@nestjs/common', {
    Global: /Only platform\/ provides something to every module\. Export the provider/,
  }),
});

ruleTester.run('banned-packages', bannedPackages, {
  valid: [
    `import { Module, ParseUUIDPipe } from '@nestjs/common';`,
    `import * as nest from '@nestjs/common'; nest.constructor; nest.toString();`,
    `import * as z from 'zod';`,
    `import { ThrottlerModule } from '@nestjs/throttler';`,
  ],
  invalid: [
    {
      code: `import { IsString } from 'class-validator';`,
      errors: [{ message: /class-validator is not used in this project\..*@ValidBody/ }],
    },
    {
      code: `import { Exclude } from 'class-transformer';`,
      errors: [{ message: /@Returns removes what a response contract does not list/ }],
    },
    {
      code: `import { ApiProperty } from '@nestjs/swagger';`,
      errors: [{ message: /generated from the route contracts/ }],
    },
    {
      code: `import { ConfigService } from '@nestjs/config';`,
      errors: [{ message: /@InjectConfig\(\) from platform\/config\/config\.js/ }],
    },
    {
      code: `import { PartialType } from '@nestjs/mapped-types';`,
      errors: [{ message: /\.pick\(\), \.omit\(\), \.partial\(\) or \.extend\(\)/ }],
    },
    {
      code: `import compression from 'compression';`,
      errors: [{ message: /compressed by the reverse proxy/ }],
    },
    ...each('@nestjs/common', {
      ValidationPipe: /`ValidationPipe` from @nestjs\/common is not used here\..*@ValidBody/,
      ParseArrayPipe: /@ValidBody and @ValidQuery/,
      ClassSerializerInterceptor: /@Returns removes what a response contract does not list/,
      SerializeOptions: /@Returns removes what a response contract does not list/,
    }),
  ],
});
