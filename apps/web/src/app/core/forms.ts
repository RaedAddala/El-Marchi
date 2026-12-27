import { type FieldTree, submit } from '@angular/forms/signals';
import type { FieldError } from '@el-marchi/contracts';
import { type ApiProblem, problemOf } from './api/problem';

export async function sendForm<Model extends object>(
  form: FieldTree<Model>,
  send: (value: Model) => Promise<void>,
): Promise<ApiProblem | undefined> {
  let problem: ApiProblem | undefined;
  await submit(form, async () => {
    try {
      await send(form().value());
      return undefined;
    } catch (error) {
      problem = problemOf(error);
      const errors = problem.fields.flatMap((field) => errorAt(form, field));
      if (errors.length > 0) problem = undefined;
      return errors;
    }
  });
  form().errorSummary()[0]?.fieldTree().focusBoundControl();
  return problem;
}

function errorAt<Model extends object>(form: FieldTree<Model>, { path, code, params }: FieldError) {
  const field = (form as Partial<Record<string, FieldTree<unknown>>>)[path];
  return field ? [{ kind: 'api', issue: { ...params, code }, fieldTree: field }] : [];
}
