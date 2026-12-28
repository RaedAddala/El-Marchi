import { Component, computed, inject, input } from '@angular/core';
import type { Page } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ApiData } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Notice } from '../../ui/notice';
import { Pagination } from '../../ui/pagination';
import { Skeleton } from '../../ui/skeleton';

/** Around the table of a list: while it loads, when it fails, when it is empty, and its pages. */
@Component({
  selector: 'app-list-frame',
  imports: [Notice, Pagination, Skeleton, TranslocoPipe],
  host: { class: 'block' },
  template: `
    @if (problem(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (list().value(); as page) {
      @if (page.total === 0) {
        <p class="border-y border-line py-10 text-center text-quiet">
          {{ 'manage.nothing' | transloco }}
        </p>
      } @else {
        <div
          role="region"
          tabindex="0"
          [attr.aria-label]="label()"
          [attr.aria-busy]="list().isLoading()"
          class="overflow-x-auto border-t border-line transition-opacity aria-busy:opacity-60"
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
      <app-skeleton class="h-96" />
    }
  `,
})
export class ListFrame {
  readonly list = input.required<ApiData<Page<unknown>>>();
  readonly label = input.required<string>();
  protected readonly formats = inject(Formats);
  private readonly problems = inject(ProblemTexts);
  protected readonly problem = computed(() => {
    const error = this.list().error();
    return error ? this.problems.of(problemOf(error)) : '';
  });
}
