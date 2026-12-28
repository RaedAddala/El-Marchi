import { inject, Service } from '@angular/core';
import type { FieldError } from '@el-marchi/contracts';
import { TranslocoService } from '@jsverse/transloco';
import type { FieldProblem } from '../../ui/field-errors';
import type { ApiProblem } from '../api/problem';

type Params = NonNullable<FieldError['params']>;

/** Seconds. Above it, minutes are easier to grasp. */
const A_WHILE = 90;

@Service()
export class ProblemTexts {
  private readonly texts = inject(TranslocoService);

  of(problem: ApiProblem): string {
    const { retryAfter } = problem;
    if (retryAfter !== undefined) {
      return retryAfter < A_WHILE
        ? this.texts.translate('problems.waitSeconds', { count: retryAfter })
        : this.texts.translate('problems.waitMinutes', { count: Math.ceil(retryAfter / 60) });
    }
    return (
      this.find(`problems.${problem.code}`, problem.params) ??
      this.find(`manage.problems.${problem.code}`, problem.params) ??
      this.texts.translate('problems.unknown')
    );
  }

  readonly ofField = (problem: FieldProblem): string => {
    const { code, ...params } = issueOf(problem);
    return (
      this.find(`fieldErrors.${nameOf(code, params)}`, params) ??
      this.texts.translate('fieldErrors.invalid')
    );
  };

  private find(key: string, params: Params): string | undefined {
    const known = this.texts.getTranslation(this.texts.getActiveLang());
    return key in known ? this.texts.translate(key, params) : undefined;
  }
}

function issueOf(problem: FieldProblem): Params & { code: string } {
  const issue: unknown = 'issue' in problem ? problem.issue : undefined;
  const isIssue = typeof issue === 'object' && issue !== null && 'code' in issue;
  return isIssue ? (issue as Params & { code: string }) : { code: problem.kind };
}

function nameOf(code: string, { minimum, format }: Params): string {
  if (code === 'too_small' && minimum === 1) return 'required';
  if (code === 'invalid_format' && format === 'email') return 'invalid_email';
  return code;
}
