import type { Role } from '@el-marchi/contracts';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface CurrentUser {
  readonly id: string;
  readonly roles: readonly Role[];
  /** Whether they have shown that their email address is theirs. Always true in a store without mail. */
  readonly emailVerified: boolean;
  readonly sessionId: string;
}

const users = new WeakMap<Request, CurrentUser>();

export function setCurrentUser(request: Request, user: CurrentUser): void {
  users.set(request, user);
}

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = users.get(context.switchToHttp().getRequest<Request>());
  if (!user) {
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    throw new Error(`${route} asks for the current user, but it is public: it has none.`);
  }
  return user;
});

/** For a route that is `@Public({ knowsUser: true })`. */
export const MaybeUser = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  users.get(context.switchToHttp().getRequest<Request>()),
);
