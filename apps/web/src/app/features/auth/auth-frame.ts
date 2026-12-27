import { Component, input } from '@angular/core';

@Component({
  selector: 'app-auth-frame',
  host: { class: 'page flex justify-center pt-10 md:pt-14' },
  template: `
    <div
      class="w-full max-w-md rounded-t-arch border border-line bg-surface px-6 pt-28 pb-8 sm:px-10"
    >
      <h1 class="pb-6 text-center text-[2.125rem]">{{ heading() }}</h1>
      <ng-content />
    </div>
  `,
})
export class AuthFrame {
  readonly heading = input.required<string>();
}
