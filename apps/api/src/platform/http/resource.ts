import { pageSchema, type Page } from '@el-marchi/contracts';
import { applyDecorators, Delete, Get, Patch, Post } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import * as z from 'zod';
import { Operation, Problems, type Awaitable, type RouteDecorator } from './contract.js';
import { IfMatch, Versioned } from './preconditions.js';
import { Creates, Returns, ReturnsNothing } from './response.js';
import { IdempotencyKey, IdParam, SlugParam, ValidBody, ValidQuery } from './validation.js';

/** The contract of a resource: whatever else it holds, it has an id. */
type ResourceSchema = z.ZodType<{ id: string }>;

/** What any row lets a module say in its own words. */
interface RowOptions {
  /** Instead of the id the row would give, such as `listProducts`. Never changes once published. */
  readonly operationId?: string;
  /** Instead of the summary the row would give, such as `List products`. */
  readonly summary?: string;
}

/**
 * `versioned` is for a resource several people may edit, whose contract
 * therefore has a `version`. On any other resource the option does not compile.
 */
type VersionedOption<Schema extends z.ZodType, Flag extends boolean> =
  z.output<Schema> extends { version: number }
    ? { readonly versioned?: Flag }
    : { readonly versioned?: never };

/** Parameters a handler receives only when the row was given an option. */
type When<Flag extends boolean, Parameters extends unknown[]> = Flag extends true ? Parameters : [];

type BodyOf<Body extends z.ZodType | undefined> = Body extends z.ZodType
  ? [body: z.output<Body>]
  : [];

/**
 * The decorator of one row. It fits a handler that takes these parameters, in
 * this order, followed by any of its own, and that returns this result.
 */
type Row<Parameters extends unknown[], Result> = RouteDecorator<
  (...parameters: [...Parameters, ...never[]]) => Awaitable<Result>
>;

/** What a resource shows of itself to one that is declared within it. */
interface ParentResource {
  readonly name: string;
  readonly path: string;
  readonly nested: boolean;
}

interface ResourceDefinition<
  Schema extends ResourceSchema,
  Within extends ParentResource | undefined,
> {
  /** What one of them is called, in PascalCase: `Product`, `SellerOrder`. */
  readonly name: string;
  /** What they are called in a path, in kebab-case: `products`, `seller-orders`. */
  readonly plural: string;
  /** The contract every row but `List` and `Delete` answers with. */
  readonly schema: Schema;
  /** The resource this one belongs to: `/products/{productId}/images`. One level only. */
  readonly within?: Within;
}

/**
 * The routes of one resource, as one decorator per row of the resource
 * template. A row sets the method, the path, the status, the operation id, the
 * response contract and the problems of its route, and hands the handler its
 * parameters in a fixed order; the handler puts no decorator on those. What
 * else a handler needs follows them, with a decorator of its own:
 *
 * ```ts
 * @products.Update({ body: updateProductSchema, versioned: true })
 * update(id: string, body: UpdateProduct, version: number, @RequestLocale() locale: string) {}
 * ```
 *
 * A handler that takes the parameters in another order, or of another type, or
 * that returns something the contract does not accept, does not compile.
 */
export interface Resource<Schema extends ResourceSchema, Parent extends unknown[] = []> {
  readonly name: string;
  /** For `@Controller(...)`: `products`, or `products/:productId/images` when nested. */
  readonly path: string;
  /** Whether it belongs to another resource, whose id every handler then receives first. */
  readonly nested: boolean;

  /**
   * `GET /products`: 200 with a page of `item`, or of the resource when no
   * lighter contract is given. The handler receives the parsed query. The
   * operation is named after the path: `listProducts`, `listProductImages`.
   */
  List<Query extends z.ZodType, Item extends z.ZodType = Schema>(
    options: RowOptions & { readonly query: Query; readonly item?: Item },
  ): Row<[...Parent, query: z.output<Query>], Page<z.input<Item>>>;

  /**
   * `POST /products`: 201 with the resource and its `Location`. The handler
   * receives the parsed body, then the `Idempotency-Key` when `idempotent`.
   */
  Create<Body extends z.ZodType, Idempotent extends boolean = false>(
    options: RowOptions & { readonly body: Body; readonly idempotent?: Idempotent },
  ): Row<[...Parent, body: z.output<Body>, ...When<Idempotent, [key: string]>], z.input<Schema>>;

  /**
   * `GET /products/{id}`: 200 with the resource, and its version as the
   * `ETag` when `versioned`. The handler receives the id.
   */
  Read<Flag extends boolean = false>(
    options?: RowOptions & VersionedOption<Schema, Flag>,
  ): Row<[...Parent, id: string], z.input<Schema>>;

  /** `GET /products/by-slug/{slug}`: 200 with the resource. The handler receives the slug. */
  ReadBySlug(options?: RowOptions): Row<[...Parent, slug: string], z.input<Schema>>;

  /**
   * `PATCH /products/{id}`: 200 with the resource. The handler receives the
   * id, the parsed body, and when `versioned` the version from `If-Match`; the
   * version of what it returns is then sent as the new `ETag`.
   */
  Update<Body extends z.ZodType, Flag extends boolean = false>(
    options: RowOptions & { readonly body: Body } & VersionedOption<Schema, Flag>,
  ): Row<
    [...Parent, id: string, body: z.output<Body>, ...When<Flag, [version: number]>],
    z.input<Schema>
  >;

  /**
   * `DELETE /products/{id}`: 204. The handler receives the id, and when
   * `versioned` the version from `If-Match`.
   */
  Delete<Flag extends boolean = false>(
    options?: RowOptions & VersionedOption<Schema, Flag>,
  ): Row<[...Parent, id: string, ...When<Flag, [version: number]>], unknown>;

  /**
   * `POST /products/{id}/<verb>`: 200 with the resource, for a change of
   * state that is more than a field edit. The verb is kebab-case. The handler
   * receives the id, the parsed body when a contract is given, and the
   * `Idempotency-Key` when `idempotent`.
   */
  Action<Body extends z.ZodType | undefined = undefined, Idempotent extends boolean = false>(
    verb: string,
    options?: RowOptions & { readonly body?: Body; readonly idempotent?: Idempotent },
  ): Row<
    [...Parent, id: string, ...BodyOf<Body>, ...When<Idempotent, [key: string]>],
    z.input<Schema>
  >;
}

const NAME = /^(?:[A-Z][a-z0-9]+)+$/;
const KEBAB = /^[a-z]+(?:-[a-z]+)*$/;

/** `SellerOrder` becomes `seller order`. */
function toWords(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
}

/** `seller-orders` becomes `SellerOrders`. */
function toPascalCase(kebab: string): string {
  return kebab
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function hasVersion(schema: z.ZodType): boolean {
  return schema instanceof z.ZodObject && 'version' in schema.shape;
}

/**
 * The typed decorators check a handler when they are written on it. Inside a
 * row they are parts: the row makes that check itself, on the whole handler.
 */
function part(decorator: RouteDecorator<never>): MethodDecorator {
  return decorator as MethodDecorator;
}

/** The positions of a handler's parameters that already have a decorator. */
function decoratedParameters(target: object, method: string | symbol): Set<number> {
  const declared = (Reflect.getMetadata(ROUTE_ARGS_METADATA, target.constructor, method) ??
    {}) as Record<string, { index: number }>;
  return new Set(Object.values(declared).map((parameter) => parameter.index));
}

interface RowSpec {
  /** The method and the path below the resource's own. */
  readonly route: MethodDecorator;
  readonly operationId: string;
  readonly summary: string;
  readonly response: MethodDecorator;
  /** What the handler itself can answer; 400 comes with the parameters. */
  readonly problems: readonly number[];
  /** What the handler receives, in order, after the id of the parent. */
  readonly parameters: readonly ParameterDecorator[];
}

/**
 * Declares a resource and returns one route decorator per row of the resource
 * template, so that its routes cannot differ from it:
 *
 * ```ts
 * const products = resource({ name: 'Product', plural: 'products', schema: productSchema });
 *
 * @Tag('Catalog', 'Products and categories.')
 * @Controller(products.path)
 * export class ProductsController {
 *   @products.List({ query: listProductsQuerySchema, item: productSummarySchema })
 *   list(query: ListProductsQuery) {}
 *
 *   @products.Read()
 *   read(id: string) {}
 * }
 * ```
 *
 * A row that does not apply is left out. A route that is no row of a resource
 * is written by hand, with the decorators the rows are made of.
 */
export function resource<
  Schema extends ResourceSchema,
  Within extends ParentResource | undefined = undefined,
>(
  definition: ResourceDefinition<Schema, Within>,
): Resource<Schema, Within extends ParentResource ? [parentId: string] : []> {
  const { name, plural, schema, within } = definition;
  if (!NAME.test(name)) {
    throw new Error(`A resource is named in PascalCase, as in "SellerOrder": "${name}" is not.`);
  }
  if (!KEBAB.test(plural)) {
    throw new Error(
      `The plural of ${name} is its path, in kebab-case, as in "seller-orders": "${plural}" is not.`,
    );
  }
  if (within?.nested) {
    throw new Error(
      `${name} cannot be within ${within.name}, which is itself within another resource: ` +
        'a resource is nested one level at most, and addressed on its own once it has an id.',
    );
  }

  const one = toWords(name);
  // A list is named after the path: `listProducts`, and within a product
  // `listProductImages`, so that two resources may both call theirs `images`.
  const collection = `${within?.name ?? ''}${toPascalCase(plural)}`;
  const parent = within
    ? [IdParam(`${lowerFirst(within.name)}Id`, `The id of the ${toWords(within.name)}.`)]
    : [];
  const path = within ? `${within.path}/:${lowerFirst(within.name)}Id/${plural}` : plural;
  const id = (): ParameterDecorator => IdParam('id', `The id of the ${one}.`);
  /** A route under an id can always answer that nothing has it. */
  const underParent = within ? [404] : [];

  const requireVersion = (row: string): void => {
    if (!hasVersion(schema)) {
      throw new Error(
        `${name}.${row} cannot be versioned: the contract of ${name} has no "version" field.`,
      );
    }
  };

  const row = (options: RowOptions | undefined, spec: RowSpec): MethodDecorator => {
    const parameters = [...parent, ...spec.parameters];
    const decorate = applyDecorators(
      spec.route,
      Operation(options?.operationId ?? spec.operationId, options?.summary ?? spec.summary),
      spec.response,
      Problems(...spec.problems, ...underParent),
    );

    return (target, method, descriptor) => {
      const handler = `${target.constructor.name}.${String(method)}`;
      const own = decoratedParameters(target, method);
      const taken = parameters.findIndex((_parameter, index) => own.has(index));
      if (taken !== -1) {
        throw new Error(
          `${handler}: its first ${parameters.length} parameters are given by the row of ` +
            `${name}. Parameter ${taken + 1} has a decorator of its own: remove it, or move the parameter after them.`,
        );
      }
      const declared = (descriptor.value as { length: number }).length;
      for (let index = parameters.length; index < declared; index += 1) {
        if (!own.has(index)) {
          throw new Error(
            `${handler}: the row of ${name} gives it ${parameters.length} parameters. ` +
              `Parameter ${index + 1} has no decorator, so nothing would fill it.`,
          );
        }
      }

      parameters.forEach((parameter, index) => {
        parameter(target, method, index);
      });
      decorate(target, method, descriptor);
    };
  };

  return {
    name,
    path,
    nested: within !== undefined,

    List: (options) =>
      row(options, {
        route: Get(),
        operationId: `list${collection}`,
        summary: `List ${toWords(collection)}`,
        response: part(Returns(pageSchema(options.item ?? schema))),
        problems: [],
        parameters: [ValidQuery(options.query)],
      }),

    Create: (options) =>
      row(options, {
        route: Post(),
        operationId: `create${name}`,
        summary: `Create ${one}`,
        response: part(Creates(schema)),
        problems: [409],
        parameters: [ValidBody(options.body), ...(options.idempotent ? [IdempotencyKey()] : [])],
      }),

    Read: (options) => {
      if (options?.versioned) requireVersion('Read');
      return row(options, {
        route: Get(':id'),
        operationId: `get${name}`,
        summary: `Get ${one}`,
        response: options?.versioned
          ? applyDecorators(part(Returns(schema)), part(Versioned()))
          : part(Returns(schema)),
        problems: [404],
        parameters: [id()],
      });
    },

    ReadBySlug: (options) =>
      row(options, {
        route: Get('by-slug/:slug'),
        operationId: `get${name}BySlug`,
        summary: `Get ${one} by slug`,
        response: part(Returns(schema)),
        problems: [404],
        parameters: [SlugParam('slug', `The slug of the ${one}: its readable name in a URL.`)],
      }),

    Update: (options) => {
      if (options.versioned) requireVersion('Update');
      return row(options, {
        route: Patch(':id'),
        operationId: `update${name}`,
        summary: `Update ${one}`,
        response: options.versioned
          ? applyDecorators(part(Returns(schema)), part(Versioned()))
          : part(Returns(schema)),
        problems: [404, 409],
        parameters: [id(), ValidBody(options.body), ...(options.versioned ? [IfMatch()] : [])],
      });
    },

    Delete: (options) => {
      if (options?.versioned) requireVersion('Delete');
      return row(options, {
        route: Delete(':id'),
        operationId: `delete${name}`,
        summary: `Delete ${one}`,
        response: ReturnsNothing(),
        problems: [404, 409],
        parameters: [id(), ...(options?.versioned ? [IfMatch()] : [])],
      });
    },

    Action: (verb, options) => {
      if (!KEBAB.test(verb)) {
        throw new Error(
          `An action of ${name} is a verb in kebab-case, as in "reset-password": "${verb}" is not.`,
        );
      }
      const words = verb.split('-');
      return row(options, {
        route: Post(`:id/${verb}`),
        operationId: `${lowerFirst(toPascalCase(verb))}${name}`,
        summary: `${upperFirst(words.join(' '))} ${one}`,
        response: part(Returns(schema)),
        problems: [404, 409],
        parameters: [
          id(),
          ...(options?.body ? [ValidBody(options.body)] : []),
          ...(options?.idempotent ? [IdempotencyKey()] : []),
        ],
      });
    },
  };
}
