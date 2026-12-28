import { Component, input } from '@angular/core';
import { type IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';

export interface NavPage {
  readonly text: string;
  readonly link: readonly string[];
  /** Has pages below it, such as one order of a list, which count as this one. */
  readonly hasMore: boolean;
}

/** The pages of a part of the site: at the side, and on a phone in a row above. */
@Component({
  selector: 'app-side-nav',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav
      [attr.aria-label]="label()"
      class="relative mb-8 overflow-x-auto border-b border-line md:mb-0 md:border-b-0"
    >
      <ul class="flex md:flex-col">
        @for (page of pages(); track page.text) {
          <li>
            <a
              #link
              [routerLink]="page.link"
              routerLinkActive
              (isActiveChange)="$event && show(link)"
              [routerLinkActiveOptions]="page.hasMore ? within : exactly"
              ariaCurrentWhenActive="page"
              class="flex min-h-12 items-center border-b-2 border-transparent px-3 whitespace-nowrap hover:text-action aria-[current=page]:border-action aria-[current=page]:font-semibold md:border-s-2 md:border-b-0"
              >{{ page.text }}</a
            >
          </li>
        }
      </ul>
    </nav>
  `,
})
export class SideNav {
  readonly label = input.required<string>();
  readonly pages = input.required<readonly NavPage[]>();
  protected readonly exactly: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored',
  };
  protected readonly within: IsActiveMatchOptions = { ...this.exactly, paths: 'subset' };

  /** On a phone the row is longer than the screen. */
  protected show(link: HTMLElement): void {
    const nav = link.closest('nav');
    if (nav) nav.scrollLeft = link.offsetLeft + (link.offsetWidth - nav.clientWidth) / 2;
  }
}
