// @ts-check
import eslint from '@eslint/js';
import nx from '@nx/eslint-plugin';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier';
import drizzle from 'eslint-plugin-drizzle';
import n from 'eslint-plugin-n';
import regexp from 'eslint-plugin-regexp';
import security from 'eslint-plugin-security';
import sonarjs from 'eslint-plugin-sonarjs';
import { defineConfig, globalIgnores } from 'eslint/config';
import { builtinModules } from 'node:module';
import tseslint from 'typescript-eslint';
import elMarchi from './tools/eslint-plugin/src/index.js';

/** Packages the shared libraries must stay free of, so both the API and the browser can load them. */
const FRAMEWORK_PACKAGES = ['@nestjs/*', '@angular/*', 'express', 'express/*', 'rxjs', 'rxjs/*'];

/** JavaScript is for tools and configuration files only; some tools ask for `.mjs` or `.cjs`. */
const JAVASCRIPT = ['**/*.js', '**/*.mjs', '**/*.cjs'];

const API = ['apps/api/**/*.ts'];
const API_SOURCE = ['apps/api/src/**/*.ts'];
const API_TESTS = ['apps/api/test/**', 'apps/api/**/*.spec.ts'];

/** The names under which API code holds a Drizzle client. */
const DATABASE_HANDLES = ['tx', 'db', 'database'];

const MATH_RANDOM = {
  object: 'Math',
  property: 'random',
  message: 'It can be predicted. Use randomUUID(), randomInt() or randomBytes() from node:crypto.',
};
const SQL_RAW = {
  object: 'sql',
  property: 'raw',
  message:
    'It turns text into SQL as it is. Write the statement with the sql`...` tag, which sends every value as a parameter; a helper that truly needs raw SQL belongs in platform/db/.',
};

const REGEXP_WARNINGS_AS_ERRORS = Object.fromEntries(
  Object.entries(regexp.configs['flat/recommended'].rules ?? {})
    .filter(([, level]) => level === 'warn')
    .map(([rule]) => [rule, 'error']),
);

/** The sonarjs rules that read AWS CDK code. Named by prefix, so that one added by an upgrade is off too. */
const AWS_CDK_RULES_OFF = Object.fromEntries(
  Object.keys(sonarjs.rules)
    .filter((rule) => rule.startsWith('aws-'))
    .map((rule) => [`sonarjs/${rule}`, 'off']),
);

export default defineConfig(
  globalIgnores([
    '.local/',
    '.nx/',
    '**/node_modules/',
    '**/dist/',
    '**/out-tsc/',
    '**/.angular/',
    '**/coverage/',
    '**/test-output/',
    '**/test-results/',
    '**/playwright-report/',
  ]),

  {
    name: 'el-marchi/javascript',
    files: JAVASCRIPT,
    extends: [eslint.configs.recommended],
  },

  {
    // Every rule set below is scoped by the extension `.ts`. A TypeScript file
    // under another one would be compiled and shipped without any of them, so
    // there is none.
    name: 'el-marchi/extensions',
    files: ['**/*.mts', '**/*.cts', '**/*.tsx', '**/*.jsx'],
    languageOptions: { parser: tseslint.parser },
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Program',
          message:
            'Name this file .ts: the lint rules of this workspace are scoped by that extension, and none of them reads this file.',
        },
      ],
    },
  },

  {
    name: 'el-marchi/typescript',
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      '@nx': nx,
      'el-marchi': elMarchi,
    },
    rules: {
      'no-console': ['error', { allow: ['info', 'warn', 'error'] }],
      // A `switch` over a state or a code names every case, so that a new one cannot be forgotten.
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      // NestJS modules and Angular components are classes that hold nothing but a decorator.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      // As strict as the preset, but for numbers. The options replace the preset's as a
      // whole, and what is left out falls back to the rule's own, more lenient defaults.
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        {
          allowAny: false,
          allowBoolean: false,
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: false,
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],

      // Dependency rules between the folders inside each app (plan section 6, rules 1, 2, 5 and 6).
      'el-marchi/architecture': 'error',

      // Dependency rules between projects (plan section 6, rule 4), driven by the tags in project.json.
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          depConstraints: [
            { sourceTag: 'type:app', onlyDependOnLibsWithTags: ['type:lib'] },
            { sourceTag: 'type:e2e', onlyDependOnLibsWithTags: ['type:lib'] },
            {
              sourceTag: 'type:lib',
              onlyDependOnLibsWithTags: ['type:lib'],
              bannedExternalImports: FRAMEWORK_PACKAGES,
            },
            { sourceTag: 'scope:api', onlyDependOnLibsWithTags: ['scope:shared'] },
            { sourceTag: 'scope:web', onlyDependOnLibsWithTags: ['scope:shared'] },
            { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: ['scope:shared'] },
          ],
        },
      ],
    },
  },

  {
    // The general net for bugs and for code that is harder to read than it
    // needs to be, on every file of the workspace (plan section 15, part 2).
    name: 'el-marchi/code-quality',
    files: ['**/*.ts', ...JAVASCRIPT],
    extends: [sonarjs.configs.recommended, regexp.configs['flat/recommended']],
    rules: {
      // A finding fails the check or it is not a finding: nothing is only a warning.
      ...REGEXP_WARNINGS_AS_ERRORS,
      // Not in the recommended set; reports what its neighbour no-super-linear-backtracking cannot see.
      'regexp/no-super-linear-move': 'error',

      // One report per problem. Each sonarjs rule below repeats, case for case,
      // the rule named above it, which stays on.
      // @typescript-eslint/no-unused-vars (it knows the `_` prefix this code uses):
      'sonarjs/no-unused-vars': 'off',
      'sonarjs/unused-import': 'off',
      // @typescript-eslint/no-deprecated:
      'sonarjs/deprecation': 'off',
      // @typescript-eslint/no-array-delete:
      'sonarjs/no-array-delete': 'off',
      // @typescript-eslint/prefer-regexp-exec:
      'sonarjs/prefer-regexp-exec': 'off',
      // @typescript-eslint/no-duplicate-type-constituents:
      'sonarjs/no-duplicate-in-composite': 'off',
      // @typescript-eslint/no-meaningless-void-operator:
      'sonarjs/void-use': 'off',
      // ESLint's no-fallthrough, no-useless-catch, no-dupe-else-if and require-yield:
      'sonarjs/no-fallthrough': 'off',
      'sonarjs/no-useless-catch': 'off',
      'sonarjs/no-identical-conditions': 'off',
      'sonarjs/generator-without-yield': 'off',
      // ESLint's no-control-regex, no-regex-spaces and no-misleading-character-class:
      'sonarjs/no-control-regex': 'off',
      'sonarjs/no-regex-spaces': 'off',
      'sonarjs/no-misleading-character-class': 'off',
      // regexp/no-invalid-regexp, no-empty-character-class, no-dupe-characters-character-class,
      // no-useless-character-class, no-empty-group, no-empty-alternative, prefer-character-class,
      // prefer-d with prefer-w and prefer-plus-quantifier, no-useless-quantifier, no-lazy-ends:
      'sonarjs/no-invalid-regexp': 'off',
      'sonarjs/no-empty-character-class': 'off',
      'sonarjs/duplicates-in-character-class': 'off',
      'sonarjs/single-char-in-character-classes': 'off',
      'sonarjs/no-empty-group': 'off',
      'sonarjs/no-empty-alternatives': 'off',
      'sonarjs/single-character-alternation': 'off',
      'sonarjs/concise-regex': 'off',
      'sonarjs/empty-string-repetition': 'off',
      'sonarjs/no-empty-after-reluctant': 'off',
      // regexp/no-super-linear-backtracking and no-super-linear-move, no-useless-dollar-replacements:
      'sonarjs/slow-regex': 'off',
      'sonarjs/super-linear-regex': 'off',
      'sonarjs/existing-groups': 'off',
      // ESLint's no-useless-assignment and for-direction:
      'sonarjs/no-dead-store': 'off',
      'sonarjs/no-useless-increment': 'off',
      'sonarjs/for-loop-increment-sign': 'off',
      // ESLint's no-const-assign, no-undef and no-delete-var; in TypeScript the compiler, in their place:
      'sonarjs/updated-const-var': 'off',
      'sonarjs/no-implicit-global': 'off',
      'sonarjs/no-delete-var': 'off',
      // sonarjs/constructor-for-side-effects:
      'sonarjs/no-unthrown-error': 'off',
      // sonarjs/no-labels, which refuses every label:
      'sonarjs/no-case-label-in-switch': 'off',
      'sonarjs/label-position': 'off',

      // Rules that read code this workspace has none of. One comes back on
      // the day its library or syntax does.
      // AWS CDK:
      ...AWS_CDK_RULES_OFF,
      // React and JSX:
      'sonarjs/jsx-no-leaked-render': 'off',
      'sonarjs/no-hook-setter-in-body': 'off',
      'sonarjs/no-useless-react-setstate': 'off',
      'sonarjs/prefer-read-only-props': 'off',
      'sonarjs/no-debounce-throttle-in-render': 'off',
      'sonarjs/no-uniq-key': 'off',
      'sonarjs/links-identical-texts-different-targets': 'off',
      'sonarjs/no-table-as-layout': 'off',
      'sonarjs/table-header': 'off',
      'sonarjs/table-header-reference': 'off',
      'sonarjs/object-alt-content': 'off',
      // Vue:
      'sonarjs/no-mutate-reactive-state-in-updated-hook': 'off',
      'sonarjs/no-vue-class-component': 'off',
      'sonarjs/no-vue-mixins': 'off',
      // Cypress and Testing Library:
      'sonarjs/prefer-cypress-should': 'off',
      'sonarjs/testing-library-prefer-query-by-disappearance': 'off',
      'sonarjs/testing-library-query-assertion': 'off',
      // Lodash and Underscore, Axios, jQuery, DOMPurify, ethers:
      'sonarjs/avoid-mutating-nested-properties-of-shallow-clones': 'off',
      'sonarjs/memoize-cache-key': 'off',
      'sonarjs/prefer-native-lodash-alternative': 'off',
      'sonarjs/no-default-utility-imports': 'off',
      'sonarjs/prefer-native-axios-alternative': 'off',
      'sonarjs/prefer-native-jquery-alternative': 'off',
      'sonarjs/dompurify-unsafe-config': 'off',
      'sonarjs/review-blockchain-mnemonic': 'off',
      // Mocha, Chai, Jest and node:assert (the tests here are Vitest and Playwright):
      'sonarjs/chai-determinate-assertion': 'off',
      'sonarjs/disabled-timeout': 'off',
      'sonarjs/no-code-after-done': 'off',
      'sonarjs/stable-tests': 'off',
      'sonarjs/synchronous-suite-callback': 'off',
      'sonarjs/inverted-assertion-arguments': 'off',
      'sonarjs/no-same-argument-assert': 'off',
    },
  },
  {
    // A TypeScript file is also read by the compiler (`typecheck` compiles
    // every one) and by typescript-eslint. Each sonarjs rule below repeats
    // what one of the two reports. It stays on for the JavaScript files,
    // which neither of them reads.
    name: 'el-marchi/code-quality/typescript',
    files: ['**/*.ts'],
    rules: {
      // The compiler, with the error it gives:
      'sonarjs/no-extra-arguments': 'off', // TS2554
      'sonarjs/argument-type': 'off', // TS2345
      'sonarjs/in-operator-type-error': 'off', // TS2322
      'sonarjs/null-dereference': 'off', // TS18047
      'sonarjs/different-types-comparison': 'off', // TS2367
      'sonarjs/new-operator-misuse': 'off', // TS2351
      'sonarjs/no-literal-call': 'off', // TS2349
      'sonarjs/no-associative-arrays': 'off', // TS7015
      'sonarjs/block-scoped-var': 'off', // TS2454, and ESLint's no-var
      'sonarjs/comma-or-logical-or-case': 'off', // TS2695
      'sonarjs/bitwise-operators': 'off', // TS2447
      'sonarjs/future-reserved-words': 'off', // TS1214
      // @typescript-eslint/no-unnecessary-condition:
      'sonarjs/no-gratuitous-expressions': 'off',
      // @typescript-eslint/no-confusing-void-expression:
      'sonarjs/no-use-of-empty-return-value': 'off',
      // @typescript-eslint/no-redundant-type-constituents:
      'sonarjs/no-useless-intersection': 'off',
      // @typescript-eslint/no-floating-promises:
      'sonarjs/async-test-assertions': 'off',
      'sonarjs/no-try-promise': 'off',
    },
  },

  // How the API uses NestJS, PostgreSQL and Node (plan section 15, part 3).
  // Each block is one scope; a rule is on for the files of its block and
  // nowhere else. An exception is made on the line it concerns, with its reason.
  {
    name: 'el-marchi/api',
    files: API,
    plugins: { security },
    rules: {
      // No code and no expression made from data. (`eval` is sonarjs/code-eval, everywhere.)
      'security/detect-non-literal-require': 'error',
      'security/detect-non-literal-regexp': 'error',
      'security/detect-bidi-characters': 'error',
      // Tokens come from node:crypto, and secrets are compared in constant time.
      'security/detect-pseudoRandomBytes': 'error',
      'security/detect-possible-timing-attacks': 'error',
    },
  },
  {
    // The environment is read in one place, where it is validated.
    name: 'el-marchi/api/environment',
    files: API,
    ignores: [
      'apps/api/src/platform/config/**',
      'apps/api/src/main.ts',
      'apps/api/src/migrate.ts',
      'apps/api/drizzle.config.ts',
    ],
    plugins: { n },
    rules: { 'n/no-process-env': 'error' },
  },
  {
    // One query per row is the usual reason for an `await` in a loop. Tests wait in loops.
    name: 'el-marchi/api/loops',
    files: API,
    ignores: API_TESTS,
    rules: { 'no-await-in-loop': 'error' },
  },
  {
    name: 'el-marchi/api/source',
    files: API_SOURCE,
    plugins: { drizzle },
    rules: {
      // The logger is asynchronous and redacts; `console` is neither.
      // The empty options replace the methods allowed elsewhere.
      'no-console': ['error', {}],
      'no-restricted-properties': ['error', MATH_RANDOM],
      // no-restricted-properties above reports every use here, not only the ones sonarjs suspects.
      'sonarjs/pseudo-random': 'off',
      // Queries go through `Db#tx`; `db` and `database` are what platform/db calls the client itself.
      'drizzle/enforce-delete-with-where': ['error', { drizzleObjectName: DATABASE_HANDLES }],
      'drizzle/enforce-update-with-where': ['error', { drizzleObjectName: DATABASE_HANDLES }],
      'el-marchi/banned-packages': 'error',
      'el-marchi/singleton-providers': 'error',
      'el-marchi/no-forward-ref': 'error',
    },
  },
  {
    // Nothing blocks the event loop while requests are served, and no path or
    // command is made from data. Tests and scripts read files and run tools.
    name: 'el-marchi/api/serving',
    files: API_SOURCE,
    ignores: API_TESTS,
    plugins: { n, security },
    rules: {
      'n/no-sync': 'error',
      'security/detect-child-process': 'error',
      'security/detect-non-literal-fs-filename': 'error',
    },
  },
  {
    name: 'el-marchi/api/outside-platform',
    files: API_SOURCE,
    ignores: ['apps/api/src/platform/**'],
    rules: { 'el-marchi/no-global-modules': 'error' },
  },
  {
    name: 'el-marchi/api/outside-platform-http',
    files: API_SOURCE,
    ignores: ['apps/api/src/platform/http/**'],
    rules: { 'el-marchi/problem-errors': 'error' },
  },
  {
    // Replaces the list of el-marchi/api/source for these files, so it repeats it.
    name: 'el-marchi/api/outside-platform-db',
    files: API_SOURCE,
    ignores: ['apps/api/src/platform/db/**'],
    rules: { 'no-restricted-properties': ['error', MATH_RANDOM, SQL_RAW] },
  },
  {
    name: 'el-marchi/api/controllers-and-modules',
    files: ['apps/api/src/**/*.controller.ts', 'apps/api/src/modules/**/*.ts'],
    rules: { 'el-marchi/validated-input': 'error' },
  },
  {
    name: 'el-marchi/api/modules',
    files: ['apps/api/src/modules/**/*.ts'],
    rules: { 'el-marchi/declared-routes': 'error' },
  },

  {
    name: 'el-marchi/shared-libraries',
    files: ['libs/*/src/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: builtinModules.map((name) => ({
            name,
            message: 'Shared libraries also run in the browser and cannot use Node built-ins.',
          })),
          patterns: [
            {
              group: ['node:*'],
              message: 'Shared libraries also run in the browser and cannot use Node built-ins.',
            },
          ],
        },
      ],
    },
  },

  {
    name: 'el-marchi/web',
    files: ['apps/web/**/*.ts'],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
    },
  },

  {
    name: 'el-marchi/web-templates',
    files: ['apps/web/**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },

  {
    name: 'el-marchi/package-manifests',
    // Not the web app: Angular's tooling needs packages that no source file imports.
    files: ['apps/api/package.json', 'libs/*/package.json'],
    languageOptions: {
      parser: await import('jsonc-eslint-parser'),
    },
    plugins: {
      '@nx': nx,
    },
    rules: {
      // Each project declares exactly the packages its source imports.
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: [
            '{projectRoot}/vitest.config.ts',
            '{projectRoot}/drizzle.config.ts',
            '{projectRoot}/**/*.spec.ts',
            '{projectRoot}/test/**/*',
          ],
          // Peer dependencies of NestJS and nestjs-pino that the API never imports by name.
          ignoredDependencies: ['reflect-metadata', 'pino'],
        },
      ],
    },
  },

  prettier,
);
