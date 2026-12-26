import { ESLint } from 'eslint';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The rule sets of the repository, tried where they are configured: each
// snippet is linted through `eslint.config.js` as if it were saved at the path
// given with it, and the rule that should refuse it has to be among those
// that do. A rule that is switched off, misspelt, scoped to the wrong folder
// or overridden by a later block fails here.

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');

// Linting with type information is slow when the rest of `pnpm check` runs next to it.
vi.setConfig({ testTimeout: 60_000 });

/** Paths the snippets pretend to be saved at. None of them exists. */
const PLACE = {
  service: 'apps/api/src/modules/catalog/products.service.ts',
  controller: 'apps/api/src/modules/catalog/products.controller.ts',
  module: 'apps/api/src/modules/catalog/catalog.module.ts',
  platform: 'apps/api/src/platform/settings/sample.ts',
  platformController: 'apps/api/src/platform/settings/sample.controller.ts',
  platformConfig: 'apps/api/src/platform/config/sample.ts',
  platformDb: 'apps/api/src/platform/db/sample.ts',
  platformHttp: 'apps/api/src/platform/http/sample.ts',
  sourceTest: 'apps/api/src/platform/settings/sample.spec.ts',
  script: 'apps/api/scripts/sample.ts',
  test: 'apps/api/test/sample.spec.ts',
  web: 'apps/web/src/app/core/sample.ts',
  endToEnd: 'apps/web-e2e/src/sample.spec.ts',
  library: 'libs/contracts/src/common/sample.ts',
  tool: 'tools/eslint-plugin/src/sample.js',
  toolAsModule: 'apps/web/sample.conf.mjs',
};

/** Files that exist and that a rule names as an exception; only their path is used. */
const ENVIRONMENT_READERS = [
  'apps/api/src/main.ts',
  'apps/api/src/migrate.ts',
  'apps/api/drizzle.config.ts',
];

const eslint = new ESLint({
  cwd: repositoryRoot,
  // Type-aware rules refuse a file that no tsconfig includes. This lets the
  // made-up paths in, and changes nothing else of the configuration.
  overrideConfig: [
    {
      files: ['**/*.ts'],
      languageOptions: {
        parserOptions: {
          projectService: {
            allowDefaultProject: Object.values(PLACE).filter((file) => file.endsWith('.ts')),
            maximumDefaultProjectFileMatchCount_THIS_WILL_SLOW_DOWN_LINTING: 32,
          },
        },
      },
    },
  ],
});

/**
 * @param {string} filePath
 * @param {string} code
 * @returns {Promise<import('eslint').Linter.LintMessage[]>}
 */
async function lint(filePath, code) {
  const [result] = await eslint.lintText(`${code}\n`, { filePath });
  if (!result) throw new Error(`${filePath} was not linted.`);
  const broken = result.messages.find((message) => message.fatal);
  if (broken) throw new Error(`${filePath} could not be linted: ${broken.message}`);
  return result.messages;
}

/**
 * @param {string} filePath
 * @param {string} code
 */
async function rulesReporting(filePath, code) {
  return (await lint(filePath, code)).map((message) => message.ruleId);
}

const QUERIES = `
declare const db: {
  tx: {
    delete(table: unknown): { where(condition: unknown): Promise<void> } & Promise<void>;
    update(table: unknown): { set(values: unknown): { where(condition: unknown): Promise<void> } & Promise<void> };
  };
};
declare const products: unknown;
declare const condition: unknown;
`;

const BIDI_OVERRIDE = String.fromCodePoint(0x202e);

// The configuration, the plugins and the project graph are loaded by the first file that is linted.
beforeAll(async () => {
  await lint(PLACE.service, 'export const loaded = true;');
}, 120_000);

describe('code quality, on every file of the workspace', () => {
  const sameResultEitherWay = `
export function pick(first) {
  if (first) {
    return 1;
  }
  return 1;
}`;

  it.each([
    ['the API', PLACE.service],
    ['an API test', PLACE.test],
    ['an API script', PLACE.script],
    ['the web app', PLACE.web],
    ['the end-to-end tests', PLACE.endToEnd],
    ['a shared library', PLACE.library],
    ['a tool written in JavaScript', PLACE.tool],
    ['a configuration file that has to be named .mjs', PLACE.toolAsModule],
  ])('sonarjs reads %s', async (_where, place) => {
    const code = /\.m?js$/.test(place)
      ? sameResultEitherWay
      : sameResultEitherWay.replace('(first)', '(first: boolean): number');

    expect(await rulesReporting(place, code)).toContain('sonarjs/no-invariant-returns');
  });

  it.each([
    [
      'an expression that backtracks without end',
      `export const repeats = (text: string): boolean => /^(?:a+)+$/.test(text);`,
      'regexp/no-super-linear-backtracking',
    ],
    [
      'an expression that is tried again from every position',
      `export const ends = (text: string): boolean => /\\s*,\\s*$/.test(text);`,
      'regexp/no-super-linear-move',
    ],
    [
      'a character class with a shorter name',
      `export const digits = (text: string): boolean => /^[0-9]+$/.test(text);`,
      'regexp/prefer-d',
    ],
    [
      'a flag that changes nothing, which the plugin itself only warns about',
      `export const plain = (text: string): boolean => /^a$/m.test(text) && /b/s.test(text);`,
      'regexp/no-useless-flag',
    ],
    [
      'code made from text',
      `export const run = (code: string): unknown => eval(code);`,
      'sonarjs/code-eval',
    ],
    [
      'a switch that leaves out a case',
      `export function label(state: 'draft' | 'published' | 'archived'): string {
  switch (state) {
    case 'draft':
      return 'Draft';
    case 'published':
      return 'Published';
    default:
      return 'Unknown';
  }
}`,
      '@typescript-eslint/switch-exhaustiveness-check',
    ],
  ])('refuses %s', async (_what, code, rule) => {
    for (const place of [PLACE.service, PLACE.web, PLACE.library]) {
      expect(await rulesReporting(place, code), place).toContain(rule);
    }
  });

  it.each([
    'apps/api/src/modules/catalog/products.service.mts',
    'apps/api/src/platform/settings/sample.cts',
    'apps/web/src/app/core/sample.tsx',
    'tools/eslint-plugin/src/sample.jsx',
  ])('refuses %s: no rule set reads a file with that extension', async (place) => {
    expect(await rulesReporting(place, 'export const value = 1;')).toEqual([
      'no-restricted-syntax',
    ]);
  });

  it('reports a problem once: the sonarjs rule that repeats another rule is off', async () => {
    const rules = await rulesReporting(
      PLACE.service,
      `import { readFile } from 'node:fs/promises';
export const digits = (text: string): boolean => /^[0-9]+$/.test(text);
export function step(value: number): number {
  switch (value) {
    case 1:
      value++;
    case 2:
      return value;
    default:
      return 0;
  }
}`,
    );

    expect(rules).toEqual(
      expect.arrayContaining([
        '@typescript-eslint/no-unused-vars',
        'regexp/prefer-d',
        'no-fallthrough',
      ]),
    );
    expect(rules).not.toContain('sonarjs/unused-import');
    expect(rules).not.toContain('sonarjs/concise-regex');
    expect(rules).not.toContain('sonarjs/no-fallthrough');
  });

  it('leaves to the compiler what the compiler refuses, in TypeScript only', async () => {
    const twoGiven = `
export function double(value) {
  return value * 2;
}
export const result = double(1, 2);`;

    expect(await rulesReporting(PLACE.tool, twoGiven)).toContain('sonarjs/no-extra-arguments');
    expect(
      await rulesReporting(PLACE.service, twoGiven.replace('(value)', '(value: number): number')),
    ).not.toContain('sonarjs/no-extra-arguments');
  });
});

describe('performance of the API', () => {
  it.each([
    [
      'a provider built for every request',
      `import { Injectable, Scope } from '@nestjs/common';
@Injectable({ scope: Scope.REQUEST })
export class Basket {}`,
      'el-marchi/singleton-providers',
    ],
    [
      'the request injected into a provider',
      `import { Inject, Injectable } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
@Injectable()
export class Basket {
  constructor(@Inject(REQUEST) readonly request: unknown) {}
}`,
      'el-marchi/singleton-providers',
    ],
    [
      'a synchronous call',
      `import { readFileSync } from 'node:fs';
export const terms = (): string => readFileSync('terms.txt', 'utf8');`,
      'n/no-sync',
    ],
    [
      'an await inside a loop',
      `export async function loadAll(ids: string[], load: (id: string) => Promise<void>): Promise<void> {
  for (const id of ids) {
    await load(id);
  }
}`,
      'no-await-in-loop',
    ],
    [
      'compression in the application',
      `import compression from 'compression';
export const middleware = compression();`,
      'el-marchi/banned-packages',
    ],
    ['console.error', `console.error('It failed.');`, 'no-console'],
    ['console.info', `console.info('It worked.');`, 'no-console'],
    [
      'a promise nobody waits for',
      `export function start(work: () => Promise<void>): void {
  work();
}`,
      '@typescript-eslint/no-floating-promises',
    ],
    [
      'a promise where a callback is expected',
      `export function loadAll(ids: string[], load: (id: string) => Promise<void>): void {
  ids.forEach(async (id) => {
    await load(id);
  });
}`,
      '@typescript-eslint/no-misused-promises',
    ],
  ])('refuses %s', async (_what, code, rule) => {
    expect(await rulesReporting(PLACE.service, code)).toContain(rule);
  });

  it('lets scripts and tests make synchronous calls, and tests wait in a loop', async () => {
    const code = `import { readFileSync } from 'node:fs';
export async function loadAll(ids: string[], load: (id: string) => Promise<string>): Promise<string> {
  for (const id of ids) {
    await load(id);
  }
  return readFileSync('terms.txt', 'utf8');
}`;

    expect(await rulesReporting(PLACE.script, code)).not.toContain('n/no-sync');
    expect(await rulesReporting(PLACE.script, code)).toContain('no-await-in-loop');
    for (const place of [PLACE.test, PLACE.sourceTest]) {
      const rules = await rulesReporting(place, code);
      expect(rules, place).not.toContain('n/no-sync');
      expect(rules, place).not.toContain('no-await-in-loop');
    }
  });

  it('lets scripts and the other projects write to the console', async () => {
    for (const place of [PLACE.script, PLACE.web, PLACE.library]) {
      expect(await rulesReporting(place, `console.error('It failed.');`), place).not.toContain(
        'no-console',
      );
    }
  });
});

describe('security of the API', () => {
  const RAW_INPUT = [
    ['Body', '@ValidBody'],
    ['Query', '@ValidQuery'],
    ['Param', '@IdParam'],
    ['Headers', '@IdempotencyKey'],
    ['Req', 'a decorator that validates it'],
    ['Res', '@Returns'],
    ['Next', '@Returns'],
    ['Ip', 'add one in platform/'],
    ['HostParam', 'add one in platform/'],
    ['Session', 'add one in platform/'],
    ['UploadedFile', 'add one in platform/'],
    ['UploadedFiles', 'add one in platform/'],
  ];

  it.each(RAW_INPUT)(
    'refuses @%s() in a controller, and its message names: %s',
    async (name, advice) => {
      const code = `import { Controller, Post, ${name} } from '@nestjs/common';
@Controller('products')
export class ProductsController {
  @Post()
  create(@${name}() input: unknown): unknown {
    return input;
  }
}`;

      for (const place of [PLACE.controller, PLACE.platformController, PLACE.service]) {
        const reports = (await lint(place, code)).filter(
          (message) => message.ruleId === 'el-marchi/validated-input',
        );
        expect(reports, place).toHaveLength(1);
        expect(reports[0]?.message).toContain(advice);
      }
      // The validated decorators themselves are built on the raw ones, in platform/.
      expect(await rulesReporting(PLACE.platformHttp, code)).not.toContain(
        'el-marchi/validated-input',
      );
    },
  );

  it.each([
    [
      'an exception of the framework',
      `import { NotFoundException } from '@nestjs/common';
export function missing(): never {
  throw new NotFoundException();
}`,
      'el-marchi/problem-errors',
    ],
    [
      'SQL made from text',
      `import { sql } from 'drizzle-orm';
export const inOrder = (column: string): unknown => sql.raw(column);`,
      'no-restricted-properties',
    ],
    [
      'a DELETE without a condition',
      `${QUERIES}export const clear = (): Promise<void> => db.tx.delete(products);`,
      'drizzle/enforce-delete-with-where',
    ],
    [
      'an UPDATE without a condition',
      `${QUERIES}export const hideAll = (): Promise<void> => db.tx.update(products).set({ hidden: true });`,
      'drizzle/enforce-update-with-where',
    ],
    [
      'a token from Math.random',
      `export const token = (): number => Math.random();`,
      'no-restricted-properties',
    ],
    [
      'bytes from the predictable generator',
      `import crypto from 'node:crypto';
export const token = (): unknown => crypto.pseudoRandomBytes(16);`,
      'security/detect-pseudoRandomBytes',
    ],
    [
      'a secret compared with ===',
      `export function matches(password: string, given: string): boolean {
  if (password === given) {
    return true;
  }
  return false;
}`,
      'security/detect-possible-timing-attacks',
    ],
    [
      'a module loaded by a name from data',
      `declare const require: (name: string) => unknown;
export const load = (name: string): unknown => require(name);`,
      'security/detect-non-literal-require',
    ],
    [
      'a command made from data',
      `import { exec } from 'node:child_process';
export const run = (command: string): unknown => exec(command);`,
      'security/detect-child-process',
    ],
    [
      'a file name made from data',
      `import { readFile } from 'node:fs/promises';
export const read = (name: string): Promise<string> => readFile(name, 'utf8');`,
      'security/detect-non-literal-fs-filename',
    ],
    [
      'an expression made from data',
      `export const finder = (text: string): RegExp => new RegExp(text);`,
      'security/detect-non-literal-regexp',
    ],
    [
      'a buffer of a size from data',
      `/// <reference types="node" />
export const space = (size: number): Buffer => new Buffer(size);`,
      '@typescript-eslint/no-deprecated',
    ],
    [
      'text that is displayed in another order than it is read',
      `export const label = 'user${BIDI_OVERRIDE}nimda';`,
      'security/detect-bidi-characters',
    ],
  ])('refuses %s', async (_what, code, rule) => {
    expect(await rulesReporting(PLACE.service, code)).toContain(rule);
  });

  it('refuses the environment everywhere but where it is validated', async () => {
    const code = `export const databaseUrl = process.env['DATABASE_URL'];`;

    for (const place of [PLACE.service, PLACE.platform, PLACE.script, PLACE.test]) {
      expect(await rulesReporting(place, code), place).toContain('n/no-process-env');
    }
    for (const place of [PLACE.platformConfig, ...ENVIRONMENT_READERS]) {
      expect(await rulesReporting(place, code), place).not.toContain('n/no-process-env');
    }
  });

  it('refuses an exception of the framework in platform/ too, except in platform/http', async () => {
    const code = `import { HttpException } from '@nestjs/common';
export const refused = (): Error => new HttpException('refused', 403);`;

    expect(await rulesReporting(PLACE.platform, code)).toContain('el-marchi/problem-errors');
    expect(await rulesReporting(PLACE.platformHttp, code)).not.toContain(
      'el-marchi/problem-errors',
    );
  });

  it('allows raw SQL in platform/db, and Math.random nowhere in the API', async () => {
    const code = `import { sql } from 'drizzle-orm';
export const inOrder = (column: string): unknown => sql.raw(column);
export const token = (): number => Math.random();`;

    const inModule = (await lint(PLACE.service, code)).filter(
      (message) => message.ruleId === 'no-restricted-properties',
    );
    expect(inModule.map((message) => message.line)).toEqual([2, 3]);
    expect(inModule[0]?.message).toContain('sql`...`');
    expect(inModule[1]?.message).toContain('node:crypto');

    const inPlatformDb = (await lint(PLACE.platformDb, code)).filter(
      (message) => message.ruleId === 'no-restricted-properties',
    );
    expect(inPlatformDb.map((message) => message.line)).toEqual([3]);
  });

  it('takes a query for one only when it is made on the database', async () => {
    const code = `${QUERIES}
export const removeOne = (): Promise<void> => db.tx.delete(products).where(condition);
export const hideOne = (): Promise<void> => db.tx.update(products).set({ hidden: true }).where(condition);
export function forget(seen: Map<string, number>, http: { delete(path: string): void }): void {
  seen.delete('a');
  http.delete('/products/1');
}`;

    const rules = await rulesReporting(PLACE.service, code);
    expect(rules).not.toContain('drizzle/enforce-delete-with-where');
    expect(rules).not.toContain('drizzle/enforce-update-with-where');
  });

  it('lets scripts and tests run commands and open files named by data', async () => {
    const code = `import { exec } from 'node:child_process';
import { readFile } from 'node:fs/promises';
export const run = (command: string): unknown => exec(command);
export const read = (name: string): Promise<string> => readFile(name, 'utf8');`;

    for (const place of [PLACE.script, PLACE.test, PLACE.sourceTest]) {
      const rules = await rulesReporting(place, code);
      expect(rules, place).not.toContain('security/detect-child-process');
      expect(rules, place).not.toContain('security/detect-non-literal-fs-filename');
    }
  });
});

describe('design of the API', () => {
  it.each([
    [
      'an import of the inside of another module',
      PLACE.service,
      `import '../identity/users.service.js';`,
      'el-marchi/architecture',
    ],
    [
      'forwardRef',
      PLACE.service,
      `import { forwardRef, Inject, Injectable } from '@nestjs/common';
@Injectable()
export class Products {
  constructor(@Inject(forwardRef(() => Products)) readonly self: unknown) {}
}`,
      'el-marchi/no-forward-ref',
    ],
    [
      'forwardRef in platform/',
      PLACE.platform,
      `import { forwardRef } from '@nestjs/common';
export const later = forwardRef(() => Object);`,
      'el-marchi/no-forward-ref',
    ],
    [
      'a global module outside platform/',
      PLACE.module,
      `import { Global, Module } from '@nestjs/common';
@Global()
@Module({})
export class CatalogModule {}`,
      'el-marchi/no-global-modules',
    ],
    [
      'class-validator',
      PLACE.service,
      `import { IsString } from 'class-validator';
export const check = IsString;`,
      'el-marchi/banned-packages',
    ],
    [
      'class-transformer',
      PLACE.service,
      `import { plainToInstance } from 'class-transformer';
export const convert = plainToInstance;`,
      'el-marchi/banned-packages',
    ],
    [
      '@nestjs/swagger',
      PLACE.controller,
      `import { ApiTags } from '@nestjs/swagger';
export const tags = ApiTags;`,
      'el-marchi/banned-packages',
    ],
    [
      '@nestjs/config',
      PLACE.platform,
      `import { ConfigService } from '@nestjs/config';
export const config = ConfigService;`,
      'el-marchi/banned-packages',
    ],
    [
      'the validation pipe of the framework, which needs class-validator',
      PLACE.platform,
      `import { ValidationPipe } from '@nestjs/common';
export const pipe = new ValidationPipe();`,
      'el-marchi/banned-packages',
    ],
    [
      'the serializer of the framework, which needs class-transformer',
      PLACE.controller,
      `import { ClassSerializerInterceptor } from '@nestjs/common';
export const interceptor = ClassSerializerInterceptor;`,
      'el-marchi/banned-packages',
    ],
    [
      '@nestjs/mapped-types',
      PLACE.service,
      `import { PartialType } from '@nestjs/mapped-types';
export const partial = PartialType;`,
      'el-marchi/banned-packages',
    ],
  ])('refuses %s', async (_what, place, code, rule) => {
    expect(await rulesReporting(place, code)).toContain(rule);
  });

  it.each([
    ['Put', '@Patch'],
    ['All', 'GET, POST, PATCH or DELETE'],
    ['Head', 'GET, POST, PATCH or DELETE'],
    ['Options', 'GET, POST, PATCH or DELETE'],
    ['HttpCode', '@Returns(schema) answers 200'],
    ['Header', '@PublicCache()'],
    ['Redirect', 'JSON'],
    ['Render', 'JSON'],
  ])('refuses @%s() in a module, and its message names: %s', async (name, advice) => {
    const code = `import { Controller, ${name} } from '@nestjs/common';
@Controller('products')
export class ProductsController {
  @${name}('x')
  handle(): void {}
}`;

    const reports = (await lint(PLACE.controller, code)).filter(
      (message) => message.ruleId === 'el-marchi/declared-routes',
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]?.message).toContain(advice);
    // The response decorators themselves are built on these, in platform/.
    expect(await rulesReporting(PLACE.platformHttp, code)).not.toContain(
      'el-marchi/declared-routes',
    );
  });

  it('lets platform/ provide a global module', async () => {
    const code = `import { Global, Module } from '@nestjs/common';
@Global()
@Module({})
export class SampleModule {}`;

    expect(await rulesReporting(PLACE.platform, code)).not.toContain('el-marchi/no-global-modules');
  });

  it('keeps the rules of the API out of the other projects', async () => {
    const code = `import { Body, Global, HttpException, Put, Scope, forwardRef } from '@nestjs/common';
export const used = [Body, Global, HttpException, Put, Scope, forwardRef, Math.random()];
export const databaseUrl = process.env['DATABASE_URL'];`;

    for (const place of [PLACE.web, PLACE.library, PLACE.endToEnd]) {
      const rules = await rulesReporting(place, code);
      expect(
        rules.filter(
          (rule) =>
            rule?.startsWith('el-marchi/') ||
            rule?.startsWith('security/') ||
            rule?.startsWith('n/') ||
            rule?.startsWith('drizzle/') ||
            rule === 'no-restricted-properties',
        ),
        place,
      ).toEqual([]);
    }
  });
});
