import { inject, signal, type WritableSignal } from '@angular/core';
import {
  type FieldTree,
  form,
  type IgnoreUnknownProperties,
  type SchemaPath,
  type SchemaPathTree,
  submit,
  validateStandardSchema,
} from '@angular/forms/signals';
import type { FieldError } from '@el-marchi/contracts';
import { TranslocoService } from '@jsverse/transloco';
import { Toasts } from '../ui/toast';
import { type ApiProblem, problemOf } from './api/problem';
import { ProblemTexts } from './i18n/problem-texts';

interface Sending {
  readonly problem: WritableSignal<string>;
  send<Model extends object>(
    event: Event,
    form: FieldTree<Model>,
    work: (value: Model) => Promise<void>,
    done?: string,
  ): Promise<ApiProblem | undefined>;
}

export function injectSending(): Sending {
  const [texts, problems, toasts] = [
    inject(TranslocoService),
    inject(ProblemTexts),
    inject(Toasts),
  ];
  const problem = signal('');
  return {
    problem,
    send: async (event, form, work, done) => {
      event.preventDefault();
      problem.set('');
      let refusal: ApiProblem | undefined;
      const isSent = await submit(form, async () => {
        try {
          await work(form().value());
          return undefined;
        } catch (error) {
          refusal = problemOf(error);
          const errors = refusal.fields.flatMap((field) => errorAt(form, field));
          if (errors.length > 0) refusal = undefined;
          return errors;
        }
      });
      if (refusal) problem.set(problems.of(refusal));
      else if (isSent && done) toasts.show('success', texts.translate(done));
      if (!isSent) form().errorSummary()[0]?.fieldTree().focusBoundControl();
      return refusal;
    },
  };
}

function errorAt<Model extends object>(form: FieldTree<Model>, { path, code, params }: FieldError) {
  const field = (form as Partial<Record<string, FieldTree<unknown>>>)[path];
  return field ? [{ kind: 'api', issue: { ...params, code }, fieldTree: field }] : [];
}

export function schemaForm<Schema, Model extends IgnoreUnknownProperties<Schema>>(
  model: WritableSignal<Model>,
  schema: Parameters<typeof validateStandardSchema<Schema, Model>>[1],
  name: string,
): FieldTree<Model> {
  return form(
    model,
    (path) => {
      validateStandardSchema(path as SchemaPath<Model> & SchemaPathTree<Model>, schema);
    },
    { name },
  );
}
