import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Button } from '../../ui/button';

@Component({
  selector: 'app-filter',
  imports: [TranslocoPipe],
  template: `
    <!-- eslint-disable-next-line @angular-eslint/template/label-has-associated-control -- one of the two fields below -->
    <label>
      <span class="block pb-1 text-sm font-medium">{{ label() }}</span>
      @if (choices(); as known) {
        <select [name]="name()" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of known; track one) {
            <option [value]="one" [selected]="one === value()">
              {{ texts() + '.' + one | transloco: { count: 1 } }}
            </option>
          }
        </select>
      } @else {
        <input
          [type]="type()"
          [name]="name()"
          [attr.dir]="dir()"
          [value]="value() ?? ''"
          class="control"
        />
      }
    </label>
  `,
})
export class Filter {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly value = input.required<string | undefined>();
  readonly choices = input<readonly string[]>();
  readonly texts = input('');
  readonly type = input<'search' | 'date'>('search');
  readonly dir = input<'ltr'>();
}

@Component({
  selector: 'app-filters',
  imports: [Button, TranslocoPipe],
  template: `
    <form
      #form
      method="get"
      role="search"
      (submit)="$event.preventDefault(); apply(form)"
      (change)="apply(form)"
      class="flex flex-wrap items-end gap-3 pb-6"
    >
      <ng-content />
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
  `,
})
export class Filters {
  private readonly router = inject(Router);

  protected apply(form: HTMLFormElement): void {
    const typed = Array.from(new FormData(form), ([name, value]) => [
      name,
      typeof value === 'string' && value.trim() ? value.trim() : null,
    ]);
    void this.router.navigate([], {
      queryParams: { ...(Object.fromEntries(typed) as Record<string, string | null>), page: null },
      queryParamsHandling: 'merge',
    });
  }
}
