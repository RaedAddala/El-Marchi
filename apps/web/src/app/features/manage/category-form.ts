import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  applyEach,
  form,
  FormField,
  required,
  validateStandardSchema,
} from '@angular/forms/signals';
import {
  type CategoryNode,
  type Category,
  categorySchema,
  PROBLEM_CODES,
  slugSchema,
} from '@el-marchi/contracts';
import { findLocale } from '@el-marchi/i18n';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource, ifStill } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { injectActing } from './act';
import { rebase } from './rebase';

const LAST = 10_000;

const typedSchema = z.object({
  names: z.array(z.object({ locale: z.string(), name: z.string().check(z.maxLength(80)) })),
  slug: slugSchema,
  parentId: z.string(),
});

@Component({
  selector: 'app-category-form',
  imports: [Button, Control, Field, FormField, Notice, Skeleton, TranslocoPipe],
  template: `
    @if (id() !== 'new' && !category()) {
      <app-skeleton class="h-72" />
    } @else {
      <form method="post" novalidate (submit)="save($event)" class="flex flex-col gap-4">
        @if (problem(); as text) {
          <app-notice kind="danger">{{ text }}</app-notice>
        }
        @for (one of form.names; track $index) {
          <app-field [label]="nameOf(one().value().locale)">
            <input
              autocomplete="off"
              dir="auto"
              [lang]="one().value().locale"
              [formField]="one.name"
            />
          </app-field>
        }
        <app-field [label]="'manage.slug' | transloco" [hint]="'manage.slugHint' | transloco">
          <input dir="ltr" autocomplete="off" [formField]="form.slug" />
        </app-field>
        <app-field [label]="'manage.categories.parent' | transloco">
          <select [formField]="form.parentId">
            <option value="">{{ 'manage.categories.none' | transloco }}</option>
            @for (department of parents(); track department.id) {
              <option [value]="department.id">{{ department.name }}</option>
            }
          </select>
        </app-field>
        <div class="flex flex-wrap gap-3 pt-2">
          <button appButton type="submit" [busy]="form().submitting()">
            {{ 'common.save' | transloco }}
          </button>
          @if (category(); as known) {
            <button
              appButton="danger"
              type="button"
              [busy]="acting.isBusy()"
              (click)="remove(known)"
            >
              {{ 'manage.categories.delete' | transloco }}
            </button>
          }
        </div>
      </form>
    }
  `,
})
export class CategoryForm {
  /** `new` for one that is not there yet. */
  readonly id = input.required<string>();
  readonly departments = input.required<readonly CategoryNode[]>();
  readonly done = output();
  private readonly api = inject(Api);
  private readonly config = inject(StoreConfigStore);
  private readonly problems = inject(ProblemTexts);
  protected readonly acting = injectActing();

  private readonly answer = apiResource(categorySchema, () =>
    this.id() && this.id() !== 'new' ? { path: `/categories/${this.id()}` } : undefined,
  );
  protected readonly category = signal<Category | undefined>(undefined);
  protected readonly parents = computed(() =>
    this.departments().filter(({ id }) => id !== this.id()),
  );
  protected readonly problem = signal('');
  private readonly draft = signal(this.draftOf(undefined));
  protected readonly form = form(
    this.draft,
    (path) => {
      validateStandardSchema(path, typedSchema);
      applyEach(path.names, (one) => {
        required(one.name, {
          when: ({ valueOf }) => valueOf(one.locale) === this.config.value().defaultLocale,
        });
      });
    },
    { name: 'category' },
  );

  constructor() {
    effect(() => {
      const category = this.answer.value();
      if (category) {
        untracked(() => {
          this.receive(category);
        });
      }
    });
  }

  protected nameOf(code: string): string {
    return findLocale(code)?.name ?? code;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (typed) => {
      const fields = {
        slug: typed.slug,
        parentId: typed.parentId || null,
        names: typed.names.filter(({ name }) => name.trim() !== ''),
      };
      const known = this.category();
      if (known) {
        const path = `/categories/${known.id}` as const;
        await this.api.send('PATCH', path, fields, categorySchema, ifStill(known.version));
      } else {
        const last = { ...fields, position: LAST };
        await this.api.send('POST', '/categories', last, categorySchema);
      }
      this.done.emit();
    });
    if (!problem) return;
    this.problem.set(this.problems.of(problem));
    const known = this.category();
    if (known && problem.code === PROBLEM_CODES.preconditionFailed) {
      this.receive(await this.api.get(`/categories/${known.id}`, categorySchema));
    }
  }

  protected async remove({ id, version }: Category): Promise<void> {
    this.problem.set('');
    try {
      await this.api.run('DELETE', `/categories/${id}`, null, ifStill(version));
      this.done.emit();
    } catch (error) {
      this.problem.set(this.problems.of(problemOf(error)));
    }
  }

  /** What was typed stays. */
  private receive(category: Category): void {
    const [known, next] = [this.category(), this.draftOf(category)];
    this.category.set(category);
    this.draft.set(known ? rebase(this.draftOf(known), this.draft(), next).draft : next);
  }

  private draftOf(category: Category | undefined) {
    return {
      names: this.config.value().locales.map((locale) => ({
        locale,
        name: category?.names.find((one) => one.locale === locale)?.name ?? '',
      })),
      slug: category?.slug ?? '',
      parentId: category?.parentId ?? '',
    };
  }
}
