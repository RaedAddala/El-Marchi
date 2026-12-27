import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Head } from '../core/head';
import { Button } from '../ui/button';
import { StateMessage } from '../ui/state-message';

@Component({
  selector: 'app-error-page',
  imports: [Button, StateMessage, TranslocoPipe],
  template: `
    <app-state-message
      isPage
      class="page"
      [heading]="'error.title' | transloco"
      [text]="'problems.internal_error' | transloco"
    >
      <!-- A plain link to the page itself: it loads everything anew, also without scripts. -->
      <a appButton href="">{{ 'common.retry' | transloco }}</a>
    </app-state-message>
  `,
})
export class ErrorPage {
  constructor() {
    const head = inject(Head);
    head.setStatus(503);
    head.setTitle('error.title', { isPublic: false });
  }
}
