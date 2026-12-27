import { type Action, describeRoute, type Subject } from '../http/contract.js';

/** With `knowsUser`, `@MaybeUser()` says who is signed in, if anybody is. */
export function Public({ knowsUser = false } = {}): MethodDecorator {
  return describeRoute({ access: { kind: 'public', ...(knowsUser && { knowsUser }) } });
}

export function Require(action: Action, subject: Subject): MethodDecorator {
  return describeRoute({ access: { kind: 'permission', action, subject } });
}

export const RECENT_AUTH_MS = 10 * 60_000;

export function RecentAuth(): MethodDecorator {
  return describeRoute({ recentAuth: true });
}
