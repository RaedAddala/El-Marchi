import { PROBLEM_CODES } from '@el-marchi/contracts';
import type { Config } from '../../platform/config/config.js';
import { ProblemException } from '../../platform/http/problem.js';

export function requireLocales(
  config: Config,
  path: string,
  texts: readonly { readonly locale: string }[],
): void {
  const errors = texts.flatMap(({ locale }, index) =>
    config.store.locales.includes(locale)
      ? []
      : [{ path: `${path}.${index}.locale`, in: 'body' as const, code: 'invalid_value' }],
  );
  if (errors.length > 0) {
    throw new ProblemException(400, PROBLEM_CODES.validationFailed, { errors });
  }
}
