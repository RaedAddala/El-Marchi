import { Component, input, model, signal } from '@angular/core';
import { pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { apiResource } from '../../core/api/api';
import { Button } from '../../ui/button';
import { newId } from '../../ui/new-id';

const MOST = 5;

const choiceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.optional(z.string()),
  owner: z.optional(z.object({ email: z.string() })),
});

export type Choice = z.infer<typeof choiceSchema>;

@Component({
  selector: 'app-picker',
  imports: [Button, TranslocoPipe],
  host: { class: 'block' },
  template: `
    <label [attr.for]="id" class="mb-1.5 block text-note font-medium">{{ label() }}</label>
    <div class="flex gap-3">
      <input
        #typed
        [id]="id"
        type="search"
        autocomplete="off"
        (keydown.enter)="$event.preventDefault(); wanted.set(typed.value.trim())"
        class="control"
      />
      <button appButton="secondary" type="button" (click)="wanted.set(typed.value.trim())">
        {{ 'manage.filter' | transloco }}
      </button>
    </div>
    <div aria-live="polite">
      @if (found.value(); as list) {
        <ul class="flex flex-col gap-2 pt-3">
          @for (one of list.items; track one.id) {
            <li>
              <label class="choice">
                <input
                  type="radio"
                  [name]="id"
                  [checked]="chosen()?.id === one.id"
                  (change)="chosen.set(one)"
                />
                <span class="min-w-0">
                  <span class="block font-medium"
                    ><bdi>{{ one.name }}</bdi></span
                  >
                  <bdi class="text-sm break-all text-quiet">{{
                    one.email ?? one.owner?.email
                  }}</bdi>
                </span>
              </label>
            </li>
          } @empty {
            <li class="text-quiet">{{ 'manage.people.none' | transloco }}</li>
          }
        </ul>
      }
    </div>
  `,
})
export class Picker {
  readonly path = input.required<'/users' | '/sellers/managed'>();
  readonly label = input.required<string>();
  readonly chosen = model<Choice>();
  protected readonly id = newId();
  protected readonly wanted = signal('');
  protected readonly found = apiResource(pageSchema(choiceSchema), () => ({
    path: this.path(),
    query: { q: this.wanted() || undefined, status: 'active', pageSize: MOST },
  }));
}
