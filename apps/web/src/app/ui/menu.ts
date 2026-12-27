import { Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { newFieldId } from './field-errors';
import { Icon, type IconName } from './icon';

@Component({
  selector: 'app-menu',
  imports: [Icon],
  host: {
    class: 'relative inline-block',
    '(keydown.escape)': 'closeAndReturn()',
    '(focusout)': 'closeWhenLeft($event)',
  },
  template: `
    <button
      #button
      type="button"
      [attr.aria-expanded]="isOpen()"
      [attr.aria-controls]="id"
      (click)="isOpen.set(!isOpen())"
      class="flex min-h-11 items-center gap-2 rounded-control px-3 font-medium hover:bg-tint"
    >
      <app-icon [name]="icon()" />
      <span class="max-w-40 truncate max-sm:sr-only">{{ label() }}</span>
      <app-icon name="down" class="size-4!" />
    </button>
    <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -- the entries themselves take the keys and the focus -->
    <div
      [id]="id"
      [hidden]="!isOpen()"
      (click)="isOpen.set(false)"
      class="absolute end-0 top-full z-20 mt-1 min-w-52 rounded-control border border-line bg-surface py-1.5"
    >
      <ng-content />
    </div>
  `,
})
export class Menu {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  protected readonly id = newFieldId();
  protected readonly isOpen = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected closeAndReturn(): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.button().nativeElement.focus();
  }

  protected closeWhenLeft({ relatedTarget }: FocusEvent): void {
    if (relatedTarget instanceof Node && !this.host.nativeElement.contains(relatedTarget)) {
      this.isOpen.set(false);
    }
  }
}
