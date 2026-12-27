import { booleanAttribute, Component, input } from '@angular/core';

@Component({
  selector: 'app-state-message',
  host: { class: 'flex flex-col items-center gap-3 py-16 text-center' },
  template: `
    <div aria-hidden="true" class="mb-2 h-24 w-16 rounded-t-arch border-2 border-line"></div>
    @if (isPage()) {
      <h1 class="text-[clamp(1.75rem,4vw,2.875rem)]">{{ heading() }}</h1>
    } @else {
      <h2 class="text-2xl">{{ heading() }}</h2>
    }
    <p class="max-w-prose text-quiet">{{ text() }}</p>
    <div class="flex flex-wrap justify-center gap-3 pt-2"><ng-content /></div>
  `,
})
export class StateMessage {
  readonly heading = input.required<string>();
  readonly text = input.required<string>();
  readonly isPage = input(false, { transform: booleanAttribute });
}
