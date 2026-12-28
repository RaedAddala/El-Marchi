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

const FRAMEWORK_PACKAGES = ['@nestjs/*', '@angular/*', 'express', 'express/*', 'rxjs', 'rxjs/*'];

const JAVASCRIPT = ['**/*.js', '**/*.mjs', '**/*.cjs'];

const API = ['apps/api/**/*.ts'];
const API_SOURCE = ['apps/api/src/**/*.ts'];
const API_TESTS = ['apps/api/test/**'];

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
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      // Without the options left out here, the rule falls back to laxer defaults.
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

      'el-marchi/architecture': 'error',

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
    name: 'el-marchi/code-quality',
    files: ['**/*.ts', ...JAVASCRIPT],
    extends: [sonarjs.configs.recommended, regexp.configs['flat/recommended']],
    rules: {
      ...REGEXP_WARNINGS_AS_ERRORS,
      'regexp/no-super-linear-move': 'error',

      // Reported already by @typescript-eslint:
      'sonarjs/no-unused-vars': 'off',
      'sonarjs/unused-import': 'off',
      'sonarjs/deprecation': 'off',
      'sonarjs/no-array-delete': 'off',
      'sonarjs/prefer-regexp-exec': 'off',
      'sonarjs/no-duplicate-in-composite': 'off',
      'sonarjs/void-use': 'off',
      // Reported already by ESLint:
      'sonarjs/no-fallthrough': 'off',
      'sonarjs/no-useless-catch': 'off',
      'sonarjs/no-identical-conditions': 'off',
      'sonarjs/generator-without-yield': 'off',
      'sonarjs/no-control-regex': 'off',
      'sonarjs/no-regex-spaces': 'off',
      'sonarjs/no-misleading-character-class': 'off',
      // Reported already by regexp:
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
      'sonarjs/slow-regex': 'off',
      'sonarjs/super-linear-regex': 'off',
      'sonarjs/existing-groups': 'off',
      // Reported already by ESLint or the compiler:
      'sonarjs/no-dead-store': 'off',
      'sonarjs/no-useless-increment': 'off',
      'sonarjs/for-loop-increment-sign': 'off',
      'sonarjs/updated-const-var': 'off',
      'sonarjs/no-implicit-global': 'off',
      'sonarjs/no-delete-var': 'off',
      // Reported already by another sonarjs rule:
      'sonarjs/no-unthrown-error': 'off',
      'sonarjs/no-case-label-in-switch': 'off',
      'sonarjs/label-position': 'off',

      // For libraries this workspace does not use:
      'sonarjs/prefer-cypress-should': 'off',
      'sonarjs/avoid-mutating-nested-properties-of-shallow-clones': 'off',
      'sonarjs/memoize-cache-key': 'off',
      'sonarjs/prefer-native-lodash-alternative': 'off',
      'sonarjs/no-default-utility-imports': 'off',
      'sonarjs/prefer-native-axios-alternative': 'off',
      'sonarjs/prefer-native-jquery-alternative': 'off',
      'sonarjs/dompurify-unsafe-config': 'off',
      'sonarjs/review-blockchain-mnemonic': 'off',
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
    name: 'el-marchi/code-quality/typescript',
    files: ['**/*.ts'],
    rules: {
      // Reported already by the compiler:
      'sonarjs/no-extra-arguments': 'off',
      'sonarjs/argument-type': 'off',
      'sonarjs/in-operator-type-error': 'off',
      'sonarjs/null-dereference': 'off',
      'sonarjs/different-types-comparison': 'off',
      'sonarjs/new-operator-misuse': 'off',
      'sonarjs/no-literal-call': 'off',
      'sonarjs/no-associative-arrays': 'off',
      'sonarjs/block-scoped-var': 'off',
      'sonarjs/comma-or-logical-or-case': 'off',
      'sonarjs/bitwise-operators': 'off',
      'sonarjs/future-reserved-words': 'off',
      // Reported already by @typescript-eslint:
      'sonarjs/no-gratuitous-expressions': 'off',
      'sonarjs/no-use-of-empty-return-value': 'off',
      'sonarjs/no-useless-intersection': 'off',
      'sonarjs/async-test-assertions': 'off',
      'sonarjs/no-try-promise': 'off',
    },
  },

  {
    name: 'el-marchi/api',
    files: API,
    plugins: { security },
    rules: {
      'security/detect-non-literal-require': 'error',
      'security/detect-non-literal-regexp': 'error',
      'security/detect-bidi-characters': 'error',
      'security/detect-pseudoRandomBytes': 'error',
      'security/detect-possible-timing-attacks': 'error',
    },
  },
  {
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
      'no-console': ['error', {}],
      'no-restricted-properties': ['error', MATH_RANDOM],
      'sonarjs/pseudo-random': 'off',
      'drizzle/enforce-delete-with-where': ['error', { drizzleObjectName: DATABASE_HANDLES }],
      'drizzle/enforce-update-with-where': ['error', { drizzleObjectName: DATABASE_HANDLES }],
      'el-marchi/banned-packages': 'error',
      'el-marchi/singleton-providers': 'error',
      'el-marchi/no-forward-ref': 'error',
    },
  },
  {
    name: 'el-marchi/api/serving',
    files: API_SOURCE,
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
    // Replaces the setting of el-marchi/api/source, so it repeats MATH_RANDOM.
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
    name: 'el-marchi/web-app',
    files: ['apps/web/src/app/**/*.ts', 'apps/web/src/app/**/*.html'],
    plugins: { 'el-marchi': elMarchi },
    rules: {
      'el-marchi/logical-directions': 'error',
      'el-marchi/no-raw-html': 'error',
    },
  },
  {
    name: 'el-marchi/web-requests',
    files: ['apps/web/src/app/**/*.ts'],
    rules: { 'el-marchi/api-through-core': 'error' },
  },

  {
    name: 'el-marchi/web-templates',
    files: ['apps/web/**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },
  {
    name: 'el-marchi/web-texts',
    files: ['apps/web/src/app/**/*.html'],
    ignores: ['apps/web/src/app/features/gallery/**'],
    plugins: { 'el-marchi': elMarchi },
    rules: { 'el-marchi/translated-templates': 'error' },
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
      '@nx/dependency-checks': [
        'error',
        {
          ignoredFiles: [
            '{projectRoot}/vitest.config.ts',
            '{projectRoot}/drizzle.config.ts',
            '{projectRoot}/test/**/*',
            '{projectRoot}/scripts/seed/**/*',
          ],
          // Peers of other packages; no source file imports them.
          ignoredDependencies: [
            'reflect-metadata',
            'pino',
            'cache-manager',
            // Read as data, not imported.
            'cldr-core',
            'cldr-subdivisions-full',
            'keyv',
            '@aws-sdk/s3-request-presigner',
          ],
        },
      ],
    },
  },

  prettier,
);
