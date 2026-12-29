import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Head } from './head';
import { Language } from './i18n/language';
import { Button } from '../ui/button';
import { StateMessage } from '../ui/state-message';

@Component({
  selector: 'app-not-found-page',
  imports: [Button, RouterLink, StateMessage, TranslocoPipe],
  template: `
    <app-state-message
      isPage
      class="page"
      [heading]="'notFound.title' | transloco"
      [text]="'notFound.text' | transloco"
    >
      <a appButton [routerLink]="language.home()">{{ 'common.home' | transloco }}</a>
    </app-state-message>
  `,
})
export default class NotFoundPage {
  protected readonly language = inject(Language);

  constructor() {
    const head = inject(Head);
    head.setStatus(404);
    head.setTitle('notFound.title', { isPublic: false });
  }
}
