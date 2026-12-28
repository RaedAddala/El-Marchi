// @ts-check
import path from 'node:path';

/**
 * API modules and the modules each may import. A module is imported through
 * its index file; only a schema may name the tables of another module's schema
 * directly, because the whole index would make the two files import each other. Arrows point one way so the graph has no cycles;
 * a module that is not listed here may not take part in any cross-module import.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const API_MODULE_DEPENDENCIES = {
  identity: [],
  store: ['identity'],
  catalog: ['identity'],
  cart: ['catalog', 'identity'],
  shipping: ['catalog', 'identity'],
  orders: ['cart', 'catalog', 'identity', 'shipping'],
  payments: ['identity', 'orders'],
  privacy: ['cart', 'identity', 'orders'],
};

/**
 * Folders of the web app and the folders each may import.
 * A feature may also import its own files, but never another feature.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const WEB_LAYER_DEPENDENCIES = {
  ui: [],
  core: ['ui'],
  layout: ['core', 'ui'],
  feature: ['core', 'ui'],
};

const API_SOURCE = '/apps/api/src/';
const WEB_SOURCE = '/apps/web/src/app/';
const MODULE_ENTRY = /^(?:index(?:\.[jt]s)?)?$/;
const CONTROLLER_FILE = /\.controller\.ts$/;
const SCHEMA_FILE = /^\w[\w-]*\.schema\.[jt]s$/;
const DATA_ACCESS_FILE = /\.(?:queries|schema)(?:\.[jt]s)?$/;
const DATA_ACCESS_PACKAGE = /^(?:(?:node:)?fs(?:\/.*)?|drizzle-orm(?:\/.*)?|pg)$/;

/**
 * @typedef {{ app: 'api', layer: 'root' | 'platform' }
 *   | { app: 'api', layer: 'module', name: string, inner: string }
 *   | { app: 'web', layer: 'root' | 'core' | 'ui' | 'layout' }
 *   | { app: 'web', layer: 'feature', name: string }} Place
 */

/**
 * Says where in the architecture an absolute file path sits.
 * @param {string} file
 * @returns {Place | undefined}
 */
function locate(file) {
  const normalized = file.split(path.sep).join('/');

  const apiStart = normalized.lastIndexOf(API_SOURCE);
  if (apiStart !== -1) {
    const [first, name, ...rest] = normalized.slice(apiStart + API_SOURCE.length).split('/');
    if (first === 'platform') return { app: 'api', layer: 'platform' };
    if (first === 'modules' && name) {
      return { app: 'api', layer: 'module', name, inner: rest.join('/') };
    }
    return { app: 'api', layer: 'root' };
  }

  const webStart = normalized.lastIndexOf(WEB_SOURCE);
  if (webStart !== -1) {
    const [first, name] = normalized.slice(webStart + WEB_SOURCE.length).split('/');
    if (first === 'core' || first === 'ui' || first === 'layout') {
      return { app: 'web', layer: first };
    }
    if (first === 'features' && name) return { app: 'web', layer: 'feature', name };
    return { app: 'web', layer: 'root' };
  }

  return undefined;
}

/**
 * @param {Extract<Place, { app: 'api' }>} from
 * @param {Extract<Place, { app: 'api' }>} to
 * @returns {{ messageId: string, data?: Record<string, string> } | undefined}
 */
function checkApi(from, to) {
  if (to.layer === 'root') return from.layer === 'root' ? undefined : { messageId: 'apiRoot' };
  if (to.layer !== 'module') return undefined;

  if (from.layer === 'platform') return { messageId: 'platformImportsModule' };
  if (from.layer === 'module' && from.name === to.name) return undefined;

  if (from.layer === 'module') {
    const allowed = API_MODULE_DEPENDENCIES[from.name];
    if (!allowed || !(to.name in API_MODULE_DEPENDENCIES) || !allowed.includes(to.name)) {
      return { messageId: 'moduleDependency', data: { from: from.name, to: to.name } };
    }
  }
  const isSchemaPair =
    from.layer === 'module' && SCHEMA_FILE.test(from.inner) && SCHEMA_FILE.test(to.inner);
  if (!MODULE_ENTRY.test(to.inner) && !isSchemaPair) {
    return { messageId: 'moduleInternals', data: { to: to.name } };
  }
  return undefined;
}

/**
 * @param {Extract<Place, { app: 'web' }>} from
 * @param {Extract<Place, { app: 'web' }>} to
 * @returns {{ messageId: string, data?: Record<string, string> } | undefined}
 */
function checkWeb(from, to) {
  if (from.layer === 'root') return undefined;
  if (from.layer === 'feature' && to.layer === 'feature') {
    return from.name === to.name
      ? undefined
      : { messageId: 'featureImportsFeature', data: { from: from.name, to: to.name } };
  }
  if (from.layer === to.layer) return undefined;
  if (WEB_LAYER_DEPENDENCIES[from.layer]?.includes(to.layer)) return undefined;
  return { messageId: 'webLayer', data: { from: from.layer, to: to.layer } };
}

/**
 * An import from one app into the other is not this rule's to judge.
 * @param {Place} from
 * @param {Place} to
 * @returns {{ messageId: string, data?: Record<string, string> } | undefined}
 */
function checkPlaces(from, to) {
  if (from.app === 'api' && to.app === 'api') return checkApi(from, to);
  if (from.app === 'web' && to.app === 'web') return checkWeb(from, to);
  return undefined;
}

/** @type {import('eslint').Rule.RuleModule} */
export const architecture = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce the dependency rules between the folders of the API and the web app',
    },
    schema: [],
    messages: {
      platformImportsModule:
        'platform/ holds infrastructure and must not import from modules/. Move the shared part into platform/ or have the module call it.',
      moduleDependency:
        'Module "{{from}}" may not import module "{{to}}". The allowed directions are listed in tools/eslint-plugin/src/architecture.js.',
      moduleInternals:
        'Import module "{{to}}" through its index.ts only; its other files are private to it. A *.schema.ts may import its *.schema.ts.',
      apiRoot:
        'The files at the top of src/ put the application together. Nothing below them may import them.',
      controllerDataAccess:
        'Controllers handle HTTP only. Put queries and file access in a service and call that.',
      featureImportsFeature:
        'Feature "{{from}}" may not import feature "{{to}}". Move what they share into core/ or ui/.',
      webLayer: '{{from}}/ may not import from {{to}}/.',
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const from = locate(filename);
    if (!from) return {};
    const isController = from.app === 'api' && CONTROLLER_FILE.test(filename);

    /** @param {import('estree').Node & { source?: import('estree').Node | null }} node */
    function check(node) {
      const source = node.source;
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
      const specifier = source.value;

      if (!specifier.startsWith('.')) {
        if (isController && DATA_ACCESS_PACKAGE.test(specifier)) {
          context.report({ node: source, messageId: 'controllerDataAccess' });
        }
        return;
      }
      if (isController && DATA_ACCESS_FILE.test(specifier)) {
        context.report({ node: source, messageId: 'controllerDataAccess' });
        return;
      }

      const to = locate(path.resolve(path.dirname(filename), specifier));
      if (!to) return;
      const problem = checkPlaces(from, to);
      if (problem) context.report({ node: source, ...problem });
    }

    return {
      ImportDeclaration: check,
      ImportExpression: check,
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
    };
  },
};
