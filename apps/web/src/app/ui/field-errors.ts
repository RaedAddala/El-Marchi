import { InjectionToken } from '@angular/core';

export interface FieldProblem {
  readonly kind: string;
  readonly message?: string;
}

export const FIELD_ERROR_TEXT = new InjectionToken<(problem: FieldProblem) => string>(
  'FIELD_ERROR_TEXT',
  { providedIn: 'root', factory: () => (problem) => problem.message ?? problem.kind },
);
