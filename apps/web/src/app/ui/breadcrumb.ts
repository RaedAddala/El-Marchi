import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

export interface Crumb {
  readonly text: string;
  readonly link?: readonly string[];
}

@Component({
  selector: 'app-breadcrumb',
  imports: [Icon, RouterLink],
  template: `
    <nav [attr.aria-label]="label()">
      <ol class="flex flex-wrap items-center gap-x-1 text-[0.9375rem]">
        @for (crumb of crumbs(); track $index) {
          <li class="flex items-center gap-1">
            @if ($index > 0) {
              <app-icon name="chevron" class="size-4! text-quiet rtl:-scale-x-100" />
            }
            @if (crumb.link) {
              <a [routerLink]="crumb.link" class="py-2 text-quiet hover:text-action">{{
                crumb.text
              }}</a>
            } @else {
              <span aria-current="page" class="py-2">{{ crumb.text }}</span>
            }
          </li>
        }
      </ol>
    </nav>
  `,
})
export class Breadcrumb {
  readonly label = input.required<string>();
  readonly crumbs = input.required<readonly Crumb[]>();
}
