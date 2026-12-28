import type * as z from 'zod';

interface ResponseContract {
  readonly schema?: z.core.$ZodType;
  readonly location?: boolean;
}

export interface CachePolicy {
  /** Seconds. */
  readonly maxAge: number;
  /** Seconds after that in which the old answer may be shown while a new one is fetched. */
  readonly staleFor?: number;
}

export type Action = 'read' | 'create' | 'update' | 'delete';

/** `Account` is the signed-in person's own, `User` anybody's, as staff see it. */
export type Subject =
  | 'Account'
  | 'User'
  | 'AuthEvent'
  | 'Setting'
  | 'Job'
  | 'Category'
  | 'Product'
  | 'Seller'
  | 'Shipping'
  | 'Order'
  | 'Payment';

type RouteAccess =
  | { readonly kind: 'public'; readonly knowsUser?: boolean }
  | { readonly kind: 'permission'; readonly action: Action; readonly subject: Subject };

export interface RouteContract {
  readonly response?: ResponseContract;
  readonly upload?: boolean;
  readonly varies: readonly string[];
  readonly cache?: CachePolicy;
  readonly versioned?: boolean;
  readonly access?: RouteAccess;
  readonly recentAuth?: boolean;
  /** Called by the server of a payment provider, which knows nothing of our pages. */
  readonly webhook?: boolean;
}

export type Awaitable<Value> = Value | Promise<Value>;

/** Generic, so that the handler may be `async` or take more parameters than the shape. */
export type RouteDecorator<Shape> = <Handler extends Shape>(
  target: object,
  method: string | symbol,
  descriptor: TypedPropertyDescriptor<Handler>,
) => void;

const ROUTE_CONTRACT = Symbol('ROUTE_CONTRACT');

export function routeContractOf(handler: object): RouteContract {
  return (
    (Reflect.getMetadata(ROUTE_CONTRACT, handler) as RouteContract | undefined) ?? { varies: [] }
  );
}

function declare(handler: object, change: Partial<RouteContract>): void {
  const current = routeContractOf(handler);
  const varies = [...current.varies, ...(change.varies ?? [])];
  Reflect.defineMetadata(ROUTE_CONTRACT, { ...current, ...change, varies }, handler);
}

export function describeRoute(change: Partial<RouteContract>): MethodDecorator {
  return (_target, _method, descriptor) => {
    declare(descriptor.value as object, change);
  };
}

export function describeRouteOfParameter(
  target: object,
  method: string | symbol | undefined,
  change: Partial<RouteContract>,
): void {
  const handler = (target as Record<string | symbol, object | undefined>)[method ?? ''];
  if (!handler) throw new Error('Only the parameters of a route can be described.');
  declare(handler, change);
}
