import { Component, model, signal } from '@angular/core';
import { pageSchema, type User, userSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Button } from '../../ui/button';
import { newId } from '../../ui/new-id';

const MOST = 5;

/** Finds one account among many, by name or address. */
@Component({
  selector: 'app-person-picker',
  imports: [Button, TranslocoPipe],
  host: { class: 'block' },
  template: `
    <label [attr.for]="id" class="mb-1.5 block text-note font-medium">{{
      'manage.people.find' | transloco
    }}</label>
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
          @for (person of list.items; track person.id) {
            <li>
              <label class="choice">
                <input
                  type="radio"
                  [name]="id"
                  [checked]="chosen()?.id === person.id"
                  (change)="chosen.set(person)"
                />
                <span class="min-w-0">
                  <span class="block font-medium"
                    ><bdi>{{ person.name }}</bdi></span
                  >
                  <bdi class="text-sm break-all text-quiet">{{ person.email }}</bdi>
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
export class PersonPicker {
  readonly chosen = model<User>();
  protected readonly id = newId();
  protected readonly wanted = signal('');
  protected readonly found = apiResource(
    pageSchema(userSchema),
    () =>
      this.wanted()
        ? { path: '/users', query: { q: this.wanted(), status: 'active', pageSize: MOST } }
        : undefined,
    { sameWhile: () => true },
  );
}
