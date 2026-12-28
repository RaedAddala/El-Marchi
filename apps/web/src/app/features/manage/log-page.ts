import { Component, computed, input } from '@angular/core';
import { AUTH_EVENT_TYPES, authEventSchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Button } from '../../ui/button';
import { EventsTable } from './events-table';
import { Filters, pageNumber } from './filters';
import { ListFrame } from './list-frame';

@Component({
  selector: 'app-log-page',
  imports: [Button, EventsTable, Filters, ListFrame, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.log' | transloco }}</h1>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'activity.what' | transloco }}</span>
        <select name="type" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of TYPES; track one) {
            <option [value]="one" [selected]="one === type()">
              {{ 'activity.events.' + one | transloco }}
            </option>
          }
        </select>
      </label>
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
    <app-list-frame [list]="events" [label]="'manage.pages.log' | transloco">
      <app-events-table [events]="events.value()?.items" />
    </app-list-frame>
  `,
})
export class LogPage {
  readonly type = input<string>();
  readonly page = input<string>();
  protected readonly TYPES = AUTH_EVENT_TYPES;
  private readonly known = computed(() => AUTH_EVENT_TYPES.find((one) => one === this.type()));
  protected readonly events = apiResource(
    pageSchema(authEventSchema),
    () => ({
      path: '/auth-events',
      query: { type: this.known(), page: pageNumber(this.page()) },
    }),
    { sameWhile: () => true },
  );
}
