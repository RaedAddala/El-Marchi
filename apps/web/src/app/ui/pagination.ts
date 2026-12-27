import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

export interface PaginationText {
  readonly label: string;
  readonly previous: string;
  readonly next: string;
  readonly page: (page: number) => string;
}

/** 0 stands for a gap. */
function pagesAround(current: number, last: number): number[] {
  const near = [1, current - 1, current, current + 1, last].filter(
    (page) => page >= 1 && page <= last,
  );
  const pages = [...new Set(near)].sort((a, b) => a - b);
  return pages.flatMap((page, index) => {
    const before = pages[index - 1];
    return before !== undefined && page - before > 1 ? [0, page] : [page];
  });
}

@Component({
  selector: 'app-pagination',
  imports: [Icon, RouterLink],
  template: `
    @if (last() > 1) {
      <nav [attr.aria-label]="text().label">
        <ul class="flex flex-wrap items-center justify-center gap-1">
          @if (page() > 1) {
            <li>
              <a
                [routerLink]="[]"
                [queryParams]="paramsOf(page() - 1)"
                queryParamsHandling="merge"
                rel="prev"
                [attr.aria-label]="text().previous"
                class="grid size-11 place-items-center rounded-control hover:bg-tint"
              >
                <app-icon name="chevron" class="size-5! -scale-x-100 rtl:scale-x-100" />
              </a>
            </li>
          }
          @for (number of pages(); track $index) {
            <li>
              @if (number === 0) {
                <span aria-hidden="true" class="grid size-8 place-items-center">…</span>
              } @else {
                <a
                  [routerLink]="[]"
                  [queryParams]="paramsOf(number)"
                  queryParamsHandling="merge"
                  [attr.aria-label]="text().page(number)"
                  [attr.aria-current]="number === page() ? 'page' : null"
                  class="grid size-11 place-items-center rounded-control font-medium tabular-nums hover:bg-tint aria-[current=page]:bg-action aria-[current=page]:text-on-action"
                  >{{ number }}</a
                >
              }
            </li>
          }
          @if (page() < last()) {
            <li>
              <a
                [routerLink]="[]"
                [queryParams]="paramsOf(page() + 1)"
                queryParamsHandling="merge"
                rel="next"
                [attr.aria-label]="text().next"
                class="grid size-11 place-items-center rounded-control hover:bg-tint"
              >
                <app-icon name="chevron" class="size-5! rtl:-scale-x-100" />
              </a>
            </li>
          }
        </ul>
      </nav>
    }
  `,
})
export class Pagination {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();
  readonly text = input.required<PaginationText>();

  protected readonly last = computed(() => Math.ceil(this.total() / this.pageSize()));
  protected readonly pages = computed(() => pagesAround(this.page(), this.last()));

  /** The first page is the list itself, and has one address. */
  protected paramsOf(page: number): { page: number | null } {
    return { page: page === 1 ? null : page };
  }
}
