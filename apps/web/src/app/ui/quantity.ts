import { Component, input, model } from '@angular/core';
import { Icon } from './icon';

@Component({
  selector: 'app-quantity',
  imports: [Icon],
  template: `
    <div
      role="group"
      [attr.aria-label]="label()"
      class="inline-flex items-center rounded-control border border-edge bg-surface"
    >
      <button
        type="button"
        [attr.aria-label]="fewerLabel()"
        [disabled]="value() <= min()"
        (click)="value.set(value() - 1)"
        class="grid size-12 place-items-center disabled:text-quiet disabled:opacity-50"
      >
        <app-icon name="minus" class="size-5!" />
      </button>
      <output aria-live="polite" class="min-w-10 text-center font-medium tabular-nums">{{
        value()
      }}</output>
      <button
        type="button"
        [attr.aria-label]="moreLabel()"
        [disabled]="value() >= max()"
        (click)="value.set(value() + 1)"
        class="grid size-12 place-items-center disabled:text-quiet disabled:opacity-50"
      >
        <app-icon name="plus" class="size-5!" />
      </button>
    </div>
  `,
})
export class Quantity {
  readonly value = model(1);
  readonly min = input(1);
  readonly max = input.required<number>();
  readonly label = input.required<string>();
  readonly fewerLabel = input.required<string>();
  readonly moreLabel = input.required<string>();
}
