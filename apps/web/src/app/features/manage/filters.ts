import { Directive, ElementRef, inject } from '@angular/core';
import { Router } from '@angular/router';

/** The fields of a form as the query of the address. A field that is left empty is left out. */
@Directive({
  selector: 'form[appFilters]',
  host: {
    method: 'get',
    role: 'search',
    class: 'flex flex-wrap items-end gap-3 pb-6',
    '(submit)': 'apply($event)',
    '(change)': 'apply($event)',
  },
})
export class Filters {
  private readonly router = inject(Router);
  private readonly form = inject<ElementRef<HTMLFormElement>>(ElementRef).nativeElement;

  protected apply(event: Event): void {
    event.preventDefault();
    const typed = Array.from(new FormData(this.form), ([name, value]) => [
      name,
      typeof value === 'string' && value.trim() ? value.trim() : null,
    ]);
    void this.router.navigate([], {
      queryParams: { ...(Object.fromEntries(typed) as Record<string, string | null>), page: null },
      queryParamsHandling: 'merge',
    });
  }
}

export const pageNumber = (page: string | undefined): number =>
  Math.max(1, Math.trunc(Number(page)) || 1);
