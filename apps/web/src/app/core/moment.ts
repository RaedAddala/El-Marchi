import { Component, inject, input } from '@angular/core';
import { Formats } from './i18n/formats';

@Component({
  selector: 'app-moment',
  template: '<time [dateTime]="at()">{{ formats.dateTime(at()) }}</time>',
})
export class Moment {
  readonly at = input.required<string>();
  protected readonly formats = inject(Formats);
}
