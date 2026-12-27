import { InjectionToken } from '@angular/core';

export interface FieldProblem {
  readonly kind: string;
  readonly message?: string;
}

/**
 * The fields of this folder know no language; the application provides the function that does.
 */
export const FIELD_ERROR_TEXT = new InjectionToken<(problem: FieldProblem) => string>(
  'FIELD_ERROR_TEXT',
  { providedIn: 'root', factory: () => (problem) => problem.message ?? problem.kind },
);

let made = 0;

export function newFieldId(): string {
  made += 1;
  return `field-${made}`;
}
