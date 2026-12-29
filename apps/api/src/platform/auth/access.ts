import { type Action, describeRoute, type Subject } from '../http/contract.js';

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
