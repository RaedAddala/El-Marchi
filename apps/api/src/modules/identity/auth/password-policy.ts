import { PASSWORD_ERROR_CODES, PROBLEM_CODES } from '@el-marchi/contracts';
import { ProblemException } from '../../../platform/http/problem.js';

const comparable = (text: string): string => text.normalize('NFKC').toLowerCase();

export function refuseEmailInPassword(
  password: string,
  email: string,
  field: 'password' | 'newPassword',
): void {
  if (!comparable(password).includes(comparable(email))) return;
  throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
    errors: [{ path: field, in: 'body', code: PASSWORD_ERROR_CODES.containsEmail }],
  });
}
