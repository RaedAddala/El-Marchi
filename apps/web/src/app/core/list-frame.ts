import { Component, inject, input } from '@angular/core';
import type { Page } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ApiData } from './api/api';
import { Formats } from './i18n/formats';
import { Notice } from '../ui/notice';
import { Pagination } from '../ui/pagination';
import { Scroller } from '../ui/scroller';

@Component({
  selector: 'app-list-frame',
  imports: [Notice, Pagination, Scroller, TranslocoPipe],
  host: { class: 'block' },
  template: `
    @if (list().problemText(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (list().value(); as page) {
      @if (page.total === 0) {
        <p class="border-y border-line py-10 text-center text-quiet">
          {{ 'activity.none' | transloco }}
        </p>
      } @else {
        <div
          [appScroller]="label()"
          [attr.aria-busy]="list().isLoading()"
          class="border-t border-line transition-opacity aria-busy:opacity-60"
        >
          <ng-content />
        </div>
        <app-pagination
          [page]="page.page"
          [pageSize]="page.pageSize"
          [total]="page.total"
          [text]="formats.pagination()"
          class="block pt-6"
        />
      }
    } @else {
      <div class="skeleton h-96"></div>
    }
  `,
})
export class ListFrame {
  readonly list = input.required<ApiData<Page<unknown>>>();
  readonly label = input.required<string>();
  protected readonly formats = inject(Formats);
}
