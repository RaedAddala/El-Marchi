import { Directive, input } from '@angular/core';

@Directive({
  selector: '[appScroller]',
  host: {
    role: 'region',
    tabindex: '0',
    '[attr.aria-label]': 'appScroller()',
    class: 'overflow-x-auto',
  },
})
export class Scroller {
  readonly appScroller = input.required<string>();
}
