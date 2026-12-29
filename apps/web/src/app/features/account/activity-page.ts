import { Component, computed, input } from '@angular/core';
import { activitySchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { EventsTable } from '../../core/events-table';
import { ListFrame } from '../../core/list-frame';
import { pageNumber } from '../../ui/pagination';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-activity-page',
  imports: [EventsTable, ListFrame, TranslocoPipe],
  template: `
    <h2 class="pb-4 text-part">{{ 'activity.title' | transloco }}</h2>
    <app-list-frame [list]="events" [label]="'activity.title' | transloco">
      <app-events-table [events]="events.value()?.items" />
    </app-list-frame>
  `,
})
export default class ActivityPage {
  readonly page = input<string>();
  protected readonly number = computed(() => pageNumber(this.page()));
  protected readonly events = apiResource(pageSchema(activitySchema), () => ({
    path: '/me/activity',
    query: { page: this.number(), pageSize: PAGE_SIZE },
  }));
}
