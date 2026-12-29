import type * as z from 'zod';

interface ResponseContract {
  readonly schema?: z.core.$ZodType;
  readonly location?: boolean;
}

export interface CachePolicy {
  readonly maxAge: number;
  readonly staleFor?: number;
}

export type Action = 'read' | 'create' | 'update' | 'delete';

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
  readonly webhook?: boolean;
}

export type Awaitable<Value> = Value | Promise<Value>;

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
