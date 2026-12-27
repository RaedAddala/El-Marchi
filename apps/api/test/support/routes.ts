import { RequestMethod, type INestApplicationContext } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { routeContractOf } from '../../src/platform/http/contract.js';

export function listRoutes(app: INestApplicationContext) {
  const scanner = new MetadataScanner();
  const controllers = [...app.get(ModulesContainer).values()].flatMap((module) =>
    Array.from(module.controllers.values(), ({ metatype }) => metatype as new () => object),
  );
  return controllers.flatMap((controller) => {
    const prototype = controller.prototype as Record<string, object>;
    const base = String(Reflect.getMetadata(PATH_METADATA, controller));
    const handlers = scanner
      .getAllMethodNames(prototype)
      .map((name) => prototype[name] ?? {})
      .filter((handler) => Reflect.hasMetadata(METHOD_METADATA, handler));
    return handlers.map((handler) => {
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod;
      const path = String(Reflect.getMetadata(PATH_METADATA, handler)).replace(/^\/$/, '');
      return {
        controller,
        name: `${RequestMethod[method]} ${['/api/v1', base, path].filter(Boolean).join('/')}`,
        contract: routeContractOf(handler),
      };
    });
  });
}
