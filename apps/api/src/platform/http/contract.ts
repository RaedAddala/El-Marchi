import type * as z from 'zod';

/** A path parameter or request header a route reads, with the contract it is checked against. */
export interface ParameterContract {
  readonly name: string;
  readonly in: 'path' | 'header';
  readonly required: boolean;
  readonly schema: z.ZodType;
  readonly description?: string;
  /** Set for a parameter many routes share: the API description then keeps one copy under this name. */
  readonly component?: string;
}

/** What a route answers when it succeeds. */
export interface ResponseContract {
  readonly status: number;
  /** The contract of the body; absent when there is none. */
  readonly schema?: z.ZodType;
  /** Whether the answer carries a `Location` header with the path of what was created. */
  readonly location?: boolean;
}

/** How long anyone may keep the answer of a public read. */
export interface CachePolicy {
  /** Seconds. */
  readonly maxAge: number;
}

/**
 * Everything a route declares about itself. The decorators of this folder
 * write it, and it is read twice: while a request is served, to check what
 * comes in and what goes out, and to generate the API description. The two
 * cannot disagree, because there is only this one record.
 */
export interface RouteContract {
  readonly operationId?: string;
  readonly summary?: string;
  readonly body?: z.ZodType;
  readonly query?: z.ZodType;
  readonly parameters: readonly ParameterContract[];
  readonly response?: ResponseContract;
  /** Statuses the route can answer with a problem, besides those every route can. */
  readonly problems: readonly number[];
  /** Request headers that change what the route answers; they become `Vary` when the answer is cached. */
  readonly varies: readonly string[];
  readonly cache?: CachePolicy;
  /** Whether the answer carries the `version` of its body as the `ETag`, for a later `If-Match`. */
  readonly versioned?: boolean;
}

/** What a handler may return: the value, or a promise of it. */
export type Awaitable<Value> = Value | Promise<Value>;

/**
 * A method decorator that only fits a handler of the given shape. Put on any
 * other handler it does not compile, which is how a route's contracts are
 * checked against the code that serves it.
 *
 * The decorator is generic over the handler on purpose: a descriptor of the
 * shape itself would demand an exact match, and refuse a handler that is
 * `async` or takes parameters of its own after the ones the route gives it.
 */
export type RouteDecorator<Shape> = <Handler extends Shape>(
  target: object,
  method: string | symbol,
  descriptor: TypedPropertyDescriptor<Handler>,
) => void;

/** A group of routes in the API description. */
export interface TagContract {
  readonly name: string;
  readonly description: string;
}

const ROUTE_CONTRACT = Symbol('ROUTE_CONTRACT');
const TAG_CONTRACT = Symbol('TAG_CONTRACT');

const EMPTY: RouteContract = { parameters: [], problems: [], varies: [] };

/** What the route handled by this function declared; empty for one that declared nothing. */
export function routeContractOf(handler: object): RouteContract {
  return (Reflect.getMetadata(ROUTE_CONTRACT, handler) as RouteContract | undefined) ?? EMPTY;
}

/** The group a controller's routes are listed under in the API description. */
export function tagOf(controller: object): TagContract | undefined {
  return Reflect.getMetadata(TAG_CONTRACT, controller) as TagContract | undefined;
}

type Change = Partial<Omit<RouteContract, 'parameters' | 'problems' | 'varies'>> & {
  readonly parameter?: ParameterContract;
  readonly problems?: readonly number[];
  readonly varies?: readonly string[];
};

const DECLARED_ONCE = ['operationId', 'body', 'query', 'response', 'cache'] as const;

/**
 * Adds to what a route declares. Several decorators describe one route, in no
 * fixed order, so lists grow and a single value may be set only once.
 */
function declare(handler: object, change: Change): void {
  const current = routeContractOf(handler);
  for (const name of DECLARED_ONCE) {
    if (change[name] !== undefined && current[name] !== undefined) {
      const route =
        'name' in handler && typeof handler.name === 'string' ? handler.name : 'A route';
      throw new Error(`${route} declares its ${name} twice.`);
    }
  }
  const { parameter, problems = [], varies = [], ...values } = change;
  const next: RouteContract = {
    ...current,
    ...values,
    parameters: parameter ? [...current.parameters, parameter] : current.parameters,
    problems: [...new Set([...current.problems, ...problems])],
    varies: [...new Set([...current.varies, ...varies])],
  };
  Reflect.defineMetadata(ROUTE_CONTRACT, next, handler);
}

/** A method decorator that adds to the contract of the route it is put on. */
export function describeRoute(change: Change): MethodDecorator {
  return (_target, _method, descriptor) => {
    declare(descriptor.value as object, change);
  };
}

/**
 * Adds to the contract of the route a parameter belongs to; for use inside a
 * parameter decorator, with the arguments that decorator received.
 */
export function describeRouteOfParameter(
  target: object,
  method: string | symbol | undefined,
  change: Change,
): void {
  const handler =
    method === undefined
      ? undefined
      : (target as Record<string | symbol, object | undefined>)[method];
  if (handler === undefined) throw new Error('Only the parameters of a route can be described.');
  declare(handler, change);
}

/**
 * Names a route in the API description. The id is what generated clients call
 * the operation, so it never changes once published: a verb and what it acts
 * on, as in `listProducts`, `getProduct`, `createProduct`, `publishProduct`.
 */
export function Operation(operationId: string, summary: string): MethodDecorator {
  return describeRoute({ operationId, summary });
}

/**
 * Declares the statuses a route can answer with a problem because of what its
 * handler does: 404 for an unknown id, 409 for a duplicate. What the request
 * decorators and the platform can answer (400, 429) is added without asking.
 */
export function Problems(...statuses: number[]): MethodDecorator {
  return describeRoute({ problems: statuses });
}

/** Puts a controller's routes in a named group of the API description. */
export function Tag(name: string, description: string): ClassDecorator {
  return (controller) => {
    Reflect.defineMetadata(TAG_CONTRACT, { name, description } satisfies TagContract, controller);
  };
}
