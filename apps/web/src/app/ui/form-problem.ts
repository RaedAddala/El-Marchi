import { Component, input } from '@angular/core';
import { Notice } from './notice';

@Component({
  selector: 'app-form-problem',
  imports: [Notice],
  host: { class: 'contents' },
  template: `@if (text()) {
    <app-notice kind="danger">{{ text() }}</app-notice>
  }`,
})
export class FormProblem {
  readonly text = input.required<string>();
}
