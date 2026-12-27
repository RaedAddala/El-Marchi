import { Component, computed, input } from '@angular/core';

const SHAPES = {
  search: ['M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13Z', 'm16 16 4.5 4.5'],
  close: ['m6 6 12 12M18 6 6 18'],
  person: ['M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8Z', 'M4 20.5c1-4.5 4-6.5 8-6.5s7 2 8 6.5'],
  chevron: ['m9 5 7 7-7 7'],
  down: ['m5 9 7 7 7-7'],
  filter: [
    'M4 7h10M18 7h2M4 17h2M10 17h10',
    'M16 5a2 2 0 1 0 0 4a2 2 0 0 0 0-4ZM8 15a2 2 0 1 0 0 4a2 2 0 0 0 0-4Z',
  ],
  plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'],
  globe: [
    'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17Z',
    'M3.5 12h17M12 3.5c-5 5-5 12 0 17c5-5 5-12 0-17Z',
  ],
  check: ['m5 12.5 4.5 4.5L19 7.5'],
} as const;

export type IconName = keyof typeof SHAPES;

@Component({
  selector: 'app-icon',
  host: { class: 'inline-block size-6 shrink-0', 'aria-hidden': 'true' },
  template: `
    <svg
      viewBox="0 0 24 24"
      class="size-full"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @for (shape of shapes(); track shape) {
        <path [attr.d]="shape" />
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected readonly shapes = computed(() => SHAPES[this.name()]);
}
