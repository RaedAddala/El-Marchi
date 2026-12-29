import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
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
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource, ifStill } from '../../core/api/api';
import { injectSending } from '../../core/forms';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { injectActing } from '../../core/act';
import { draftOn } from './rebase';
import { languageName } from '../../core/i18n/language';
import { FormProblem } from '../../ui/form-problem';

const typedSchema = z.object({
  names: z.array(z.object({ locale: z.string(), name: z.string().check(z.maxLength(80)) })),
  slug: slugSchema,
  parentId: z.string(),
});

@Component({
  selector: 'app-category-form',
  imports: [Button, Control, Field, FormField, FormProblem, TranslocoPipe],
  template: `
    @if (id() !== 'new' && !category()) {
      <div class="skeleton h-72"></div>
    } @else {
      <form method="post" novalidate (submit)="save($event)" class="flex flex-col gap-4">
        <app-form-problem [text]="sending.problem()" />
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
        <app-field
          [label]="'manage.products.slug' | transloco"
          [hint]="'manage.slugHint' | transloco"
        >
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
              {{ 'address.delete' | transloco }}
            </button>
          }
        </div>
      </form>
    }
  `,
})
export class CategoryForm {
  readonly id = input.required<string>();
  readonly departments = input.required<readonly CategoryNode[]>();
  readonly done = output();
  private readonly api = inject(Api);
  private readonly config = inject(StoreConfigStore);
  protected readonly acting = injectActing();

  private readonly answer = apiResource(categorySchema, () =>
    this.id() && this.id() !== 'new' ? { path: `/categories/${this.id()}` } : undefined,
  );
  protected readonly category = linkedSignal(() => this.answer.value());
  protected readonly parents = computed(() =>
    this.departments().filter(({ id }) => id !== this.id()),
  );
  protected readonly sending = injectSending();
  private readonly draft = draftOn(this.category, (row) => this.draftOf(row));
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

  protected readonly nameOf = languageName;

  protected async save(event: Event): Promise<void> {
    const problem = await this.sending.send(event, this.form, async (typed) => {
      const fields = {
        slug: typed.slug,
        parentId: typed.parentId || null,
        names: typed.names.filter(({ name }) => name.trim() !== ''),
      };
      const known = this.category();
      if (known) {
        const path = `/categories/${known.id}` as const;
        await this.api.run('PATCH', path, fields, ifStill(known.version));
      } else {
        await this.api.run('POST', '/categories', fields);
      }
      this.done.emit();
    });
    const known = this.category();
    if (known && problem?.code === PROBLEM_CODES.preconditionFailed) {
      await this.acting.run(async () => {
        this.category.set(await this.api.get(`/categories/${known.id}`, categorySchema));
      }, null);
    }
  }

  protected async remove({ id, version }: Category): Promise<void> {
    const isDone = await this.acting.run(
      () => this.api.run('DELETE', `/categories/${id}`, null, ifStill(version)),
      null,
    );
    if (isDone) this.done.emit();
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
