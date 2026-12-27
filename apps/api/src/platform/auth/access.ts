import { describeRoute } from '../http/contract.js';
import type { Action, Subject } from './abilities.js';

export function Public(): MethodDecorator {
  return describeRoute({ access: { kind: 'public' } });
}

export function Require(action: Action, subject: Subject): MethodDecorator {
  return describeRoute({ access: { kind: 'permission', action, subject } });
}

export const RECENT_AUTH_MS = 10 * 60_000;

export function RecentAuth(): MethodDecorator {
  return describeRoute({ recentAuth: true });
}
