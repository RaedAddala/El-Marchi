import {
  RequestMethod,
  VERSION_NEUTRAL,
  type INestApplicationContext,
  type Type,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { API_DEFAULT_VERSION, API_PREFIX } from './defaults.js';

const METHODS = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
} as const;

export type RouteMethod = (typeof METHODS)[keyof typeof METHODS];

/** The order in which the methods of one path are listed, and so written in the API description. */
const METHOD_ORDER: readonly RouteMethod[] = ['get', 'post', 'put', 'patch', 'delete'];

/** One route of the versioned API, with the function that handles it. */
export interface ApiRoute {
  readonly method: RouteMethod;
  /** The path as a client calls it, parameters in braces: `/api/v1/products/{id}`. */
  readonly path: string;
  /** The major version in the path. */
  readonly version: string;
  readonly controller: Type<unknown>;
  readonly handler: object;
  /** `ProductsController.list`, for messages. */
  readonly name: string;
}

type Version = string | typeof VERSION_NEUTRAL;
/** What `@Version()` or a controller's `version` holds, when there is one. */
type DeclaredVersion = Version | Version[] | undefined;

function toList<Value>(value: Value | Value[] | undefined): Value[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Joins the parts of a path the way the framework does, and writes `:id` as `{id}`. */
function toPath(...parts: string[]): string {
  const path = `/${parts.flatMap((part) => part.split('/').filter(Boolean)).join('/')}`;
  // A wildcard or a pattern has no place in a described API.
  if (/[*(){}?+]/.test(path)) throw new Error(`The path ${path} cannot be described.`);
  return path.replace(/:(\w+)/g, '{$1}');
}

/** What a controller declares for all of its routes. */
interface DeclaredController {
  readonly controller: Type<unknown>;
  readonly paths: string[];
  readonly version: DeclaredVersion;
}

/** The routes one handler answers: one for each of its versions and paths. */
function routesOfHandler(
  declared: DeclaredController,
  methodName: string,
  handler: object,
): ApiRoute[] {
  const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
  if (requestMethod === undefined) return [];

  const name = `${declared.controller.name}.${methodName}`;
  if (!(requestMethod in METHODS)) {
    throw new Error(`${name} answers a method the API description does not cover.`);
  }
  const method = METHODS[requestMethod as keyof typeof METHODS];
  const handlerPaths = toList(Reflect.getMetadata(PATH_METADATA, handler) as string | string[]);
  const versions = toList(
    (Reflect.getMetadata(VERSION_METADATA, handler) as DeclaredVersion) ??
      declared.version ??
      API_DEFAULT_VERSION,
  );

  const routes: ApiRoute[] = [];
  for (const version of versions) {
    if (typeof version !== 'string') continue;
    for (const controllerPath of declared.paths) {
      for (const handlerPath of handlerPaths) {
        routes.push({
          method,
          path: toPath(API_PREFIX, `v${version}`, controllerPath, handlerPath),
          version,
          controller: declared.controller,
          handler,
          name,
        });
      }
    }
  }
  return routes;
}

function routesOfController(controller: Type<unknown>, scanner: MetadataScanner): ApiRoute[] {
  const prototype = controller.prototype as Record<string, object>;
  const declared: DeclaredController = {
    controller,
    paths: toList(Reflect.getMetadata(PATH_METADATA, controller) as string | string[]),
    version: Reflect.getMetadata(VERSION_METADATA, controller) as DeclaredVersion,
  };

  return scanner.getAllMethodNames(prototype).flatMap((methodName) => {
    const handler = prototype[methodName];
    return handler === undefined ? [] : routesOfHandler(declared, methodName, handler);
  });
}

/** By path, then by method. By code unit, not by locale, so the order is the same on every machine. */
function inDescriptionOrder(a: ApiRoute, b: ApiRoute): number {
  if (a.path === b.path) return METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method);
  return a.path < b.path ? -1 : 1;
}

/**
 * Lists the routes of the versioned API, `/api/v<n>/...`, from what the
 * controllers declare. A route that is deliberately outside the versions
 * (`VERSION_NEUTRAL`) is not part of that API and is left out.
 *
 * Nothing is instantiated or called, so this also works on an application
 * created in preview mode, without an environment or a database.
 */
export function listRoutes(app: INestApplicationContext): ApiRoute[] {
  const scanner = new MetadataScanner();
  const routes: ApiRoute[] = [];

  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      routes.push(...routesOfController(metatype as Type<unknown>, scanner));
    }
  }
  return routes.sort(inDescriptionOrder);
}
