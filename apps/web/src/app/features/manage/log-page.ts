import { Component, computed, input } from '@angular/core';
import { AUTH_EVENT_TYPES, authEventSchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { EventsTable } from '../../core/events-table';
import { pageNumber } from '../../ui/pagination';
import { Filter, Filters } from './filters';
import { ListFrame } from '../../core/list-frame';

@Component({
  selector: 'app-log-page',
  imports: [EventsTable, Filter, Filters, ListFrame, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.log' | transloco }}</h1>
    <app-filters>
      <app-filter
        name="type"
        [label]="'activity.what' | transloco"
        [choices]="TYPES"
        texts="activity.events"
        [value]="type()"
      />
    </app-filters>
    <app-list-frame [list]="events" [label]="'manage.pages.log' | transloco">
      <app-events-table [events]="events.value()?.items" hasPeople />
    </app-list-frame>
  `,
})
export default class LogPage {
  readonly type = input<string>();
  readonly page = input<string>();
  protected readonly TYPES = AUTH_EVENT_TYPES;
  private readonly known = computed(() => AUTH_EVENT_TYPES.find((one) => one === this.type()));
  protected readonly events = apiResource(pageSchema(authEventSchema), () => ({
    path: '/auth-events',
    query: { type: this.known(), page: pageNumber(this.page()) },
  }));
}
