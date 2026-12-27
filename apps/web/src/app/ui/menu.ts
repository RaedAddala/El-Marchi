import { Component, input } from '@angular/core';
import { newId } from './new-id';
import { Icon, type IconName } from './icon';

@Component({
  selector: 'app-menu',
  imports: [Icon],
  template: `
    <button
      type="button"
      [attr.popovertarget]="id"
      class="flex min-h-11 items-center gap-2 rounded-control px-3 font-medium hover:bg-tint"
    >
      <app-icon [name]="icon()" />
      <span class="max-w-40 truncate max-sm:sr-only">{{ label() }}</span>
      <app-icon name="down" class="size-4" />
    </button>
    <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -- the entries themselves take the keys and the focus -->
    <div #panel popover [id]="id" (click)="panel.hidePopover()" class="menu">
      <ng-content />
    </div>
  `,
})
export class Menu {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  protected readonly id = newId();
}
