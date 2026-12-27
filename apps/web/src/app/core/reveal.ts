import { Component, computed, input, signal } from '@angular/core';
import { translateSignal } from '@jsverse/transloco';
import { Icon } from '../ui/icon';

/** Shows what is typed into a password field: a long one is easier to type when it can be read. */
@Component({
  selector: 'app-reveal',
  imports: [Icon],
  host: { class: 'absolute inset-e-0 bottom-0' },
  template: `
    <button
      type="button"
      (click)="toggle()"
      class="grid size-12 place-items-center text-quiet hover:text-ink"
    >
      <app-icon [name]="isShown() ? 'eyeClosed' : 'eye'" />
      <span class="sr-only">{{ label() }}</span>
    </button>
  `,
})
export class Reveal {
  readonly field = input.required<HTMLInputElement>();
  protected readonly isShown = signal(false);
  private readonly show = translateSignal('fields.showPassword');
  private readonly hide = translateSignal('fields.hidePassword');
  protected readonly label = computed(() => (this.isShown() ? this.hide() : this.show()));

  protected toggle(): void {
    this.isShown.update((isShown) => !isShown);
    this.field().type = this.isShown() ? 'text' : 'password';
  }
}
