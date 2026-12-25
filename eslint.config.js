// @ts-check
import eslint from '@eslint/js';
import nx from '@nx/eslint-plugin';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import { builtinModules } from 'node:module';
import tseslint from 'typescript-eslint';
import elMarchi from './tools/eslint-plugin/src/index.js';

/** Packages the shared libraries must stay free of, so both the API and the browser can load them. */
const FRAMEWORK_PACKAGES = ['@nestjs/*', '@angular/*', 'express', 'rxjs'];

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
    files: ['**/*.js'],
    extends: [eslint.configs.recommended],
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
      // NestJS modules and Angular components are classes that hold nothing but a decorator.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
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
          ignoredFiles: ['{projectRoot}/vitest.config.ts', '{projectRoot}/**/*.spec.ts'],
          // Peer dependencies of NestJS that the API never imports by name.
          ignoredDependencies: ['reflect-metadata', 'rxjs'],
        },
      ],
    },
  },

  prettier,
);
