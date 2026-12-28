import { Component, computed, inject, input } from '@angular/core';
import { activitySchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Notice } from '../../ui/notice';
import { Pagination } from '../../ui/pagination';
import { Skeleton } from '../../ui/skeleton';
import { DeviceName } from '../../core/device-name';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-activity-page',
  imports: [DeviceName, Notice, Pagination, Skeleton, TranslocoPipe],
  template: `
    <h2 class="pb-4 text-part">{{ 'activity.title' | transloco }}</h2>
    @if (events.error()) {
      <app-notice kind="danger">{{ 'problems.unknown' | transloco }}</app-notice>
    } @else if (events.value(); as list) {
      <div
        role="region"
        tabindex="0"
        [attr.aria-label]="'activity.title' | transloco"
        [attr.aria-busy]="events.isLoading()"
        class="overflow-x-auto transition-opacity aria-busy:opacity-60"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{{ 'activity.what' | transloco }}</th>
              <th scope="col">{{ 'activity.where' | transloco }}</th>
              <th scope="col">{{ 'activity.when' | transloco }}</th>
            </tr>
          </thead>
          <tbody>
            @for (event of list.items; track event.id) {
              <tr>
                <td class="font-medium">{{ 'activity.events.' + event.type | transloco }}</td>
                <td>
                  <app-device-name [userAgent]="event.userAgent" />
                  <bdi class="block text-sm text-quiet">{{ event.address }}</bdi>
                </td>
                <td>
                  <time [dateTime]="event.createdAt">{{ formats.dateTime(event.createdAt) }}</time>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="3">{{ 'activity.none' | transloco }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <app-pagination
        [page]="number()"
        [pageSize]="list.pageSize"
        [total]="list.total"
        [text]="formats.pagination()"
        class="block pt-8"
      />
    } @else {
      <app-skeleton class="h-64" />
    }
  `,
})
export class ActivityPage {
  readonly page = input<string>();
  protected readonly formats = inject(Formats);
  protected readonly number = computed(() => Math.max(1, Math.trunc(Number(this.page())) || 1));
  protected readonly events = apiResource(
    pageSchema(activitySchema),
    () => ({
      path: '/me/activity',
      query: { page: this.number(), pageSize: PAGE_SIZE },
    }),
    { sameWhile: () => true },
  );
}
