import { pageSchema, type Page } from '@el-marchi/contracts';
import { applyDecorators, Delete, Get, Patch, Post } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import type * as z from 'zod';
import type { Awaitable, RouteDecorator } from './contract.js';
import { IfMatch, Versioned } from './preconditions.js';
import { Creates, Returns, ReturnsNothing } from './response.js';
import { IdempotencyKey, IdParam, ValidBody, ValidQuery } from './validation.js';

type ResourceSchema = z.core.$ZodType<{ id: string }>;

type VersionedOption<Schema extends z.core.$ZodType, Flag extends boolean> =
  z.output<Schema> extends { version: number }
    ? { readonly versioned?: Flag }
    : { readonly versioned?: never };

type When<Flag extends boolean, Parameters extends unknown[]> = Flag extends true ? Parameters : [];

type BodyOf<Body extends z.core.$ZodType | undefined> = Body extends z.core.$ZodType
  ? [body: z.output<Body>]
  : [];

type Row<Parameters extends unknown[], Result> = RouteDecorator<
  (...parameters: [...Parameters, ...never[]]) => Awaitable<Result>
>;

interface ResourceDefinition<Schema extends ResourceSchema, ParentId extends string | undefined> {
  readonly path: string;
  readonly schema: Schema;
  readonly parentId?: ParentId;
}

interface Resource<Schema extends ResourceSchema, Parent extends unknown[]> {
  readonly path: string;

  List<Query extends z.core.$ZodType, Item extends z.core.$ZodType = Schema>(options: {
    readonly query: Query;
    readonly item?: Item;
  }): Row<[...Parent, query: z.output<Query>], Page<z.input<Item>>>;

  Create<Body extends z.core.$ZodType, Idempotent extends boolean = false>(options: {
    readonly body: Body;
    readonly idempotent?: Idempotent;
  }): Row<[...Parent, body: z.output<Body>, ...When<Idempotent, [key: string]>], z.input<Schema>>;

  Read<Flag extends boolean = false>(
    options?: VersionedOption<Schema, Flag>,
  ): Row<[...Parent, id: string], z.input<Schema>>;

  Update<Body extends z.core.$ZodType, Flag extends boolean = false>(
    options: { readonly body: Body } & VersionedOption<Schema, Flag>,
  ): Row<
    [...Parent, id: string, body: z.output<Body>, ...When<Flag, [version: number]>],
    z.input<Schema>
  >;

  Delete<Flag extends boolean = false>(
    options?: VersionedOption<Schema, Flag>,
  ): Row<[...Parent, id: string, ...When<Flag, [version: number]>], unknown>;

  Action<Body extends z.core.$ZodType | undefined = undefined, Idempotent extends boolean = false>(
    verb: string,
    options?: { readonly body?: Body; readonly idempotent?: Idempotent },
  ): Row<
    [...Parent, id: string, ...BodyOf<Body>, ...When<Idempotent, [key: string]>],
    z.input<Schema>
  >;
}

/** The row checks the whole handler, so its parts need not. */
const part = (decorator: RouteDecorator<never>) => decorator as MethodDecorator;

/** Nest would pass `undefined` for a parameter nothing fills, and the compiler cannot see it. */
function requireFilled(target: object, method: string | symbol, given: number): void {
  const declared = (Reflect.getMetadata(ROUTE_ARGS_METADATA, target.constructor, method) ??
    {}) as Record<string, { index: number }>;
  const own = new Set(Object.values(declared).map(({ index }) => index));
  const { length } = (target as Record<string | symbol, () => unknown>)[method] ?? [];
  for (let index = 0; index < length; index += 1) {
    if (own.has(index) === index >= given) continue;
    throw new Error(
      `${target.constructor.name}.${String(method)}: its row gives the first ${given} parameters, ` +
        `and each one after them needs a decorator. Parameter ${index + 1} is wrong.`,
    );
  }
}

export function resource<
  Schema extends ResourceSchema,
  ParentId extends string | undefined = undefined,
>({
  path,
  schema,
  parentId,
}: ResourceDefinition<Schema, ParentId>): Resource<
  Schema,
  ParentId extends string ? [parentId: string] : []
> {
  const row = (
    route: MethodDecorator,
    response: MethodDecorator,
    own: ParameterDecorator[],
  ): MethodDecorator => {
    const parameters = [...(parentId === undefined ? [] : [IdParam(parentId)]), ...own];
    return (target, method, descriptor) => {
      requireFilled(target, method, parameters.length);
      parameters.forEach((parameter, index) => {
        parameter(target, method, index);
      });
      applyDecorators(route, response)(target, method, descriptor);
    };
  };
  const answer = (versioned = false): MethodDecorator =>
    versioned ? applyDecorators(part(Returns(schema)), part(Versioned())) : part(Returns(schema));

  return {
    path,
    List: ({ query, item }) =>
      row(Get(), part(Returns(pageSchema(item ?? schema))), [ValidQuery(query)]),
    Create: ({ body, idempotent }) =>
      row(Post(), part(Creates(schema)), [
        ValidBody(body),
        ...(idempotent ? [IdempotencyKey()] : []),
      ]),
    Read: (options) => row(Get(':id'), answer(options?.versioned), [IdParam()]),
    Update: ({ body, versioned }) =>
      row(Patch(':id'), answer(versioned), [
        IdParam(),
        ValidBody(body),
        ...(versioned ? [IfMatch()] : []),
      ]),
    Delete: (options) =>
      row(Delete(':id'), ReturnsNothing(), [IdParam(), ...(options?.versioned ? [IfMatch()] : [])]),
    Action: (verb, options) =>
      row(Post(`:id/${verb}`), answer(), [
        IdParam(),
        ...(options?.body ? [ValidBody(options.body)] : []),
        ...(options?.idempotent ? [IdempotencyKey()] : []),
      ]),
  };
}
