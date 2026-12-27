import { afterNextRender, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { accountSchema, IDENTITY_PROBLEM_CODES } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { AuthFrame } from './auth-frame';
import { takeLinkToken } from './link-token';

@Component({
  selector: 'app-confirm-email-page',
  imports: [AuthFrame, Button, Notice, RouterLink, TranslocoPipe],
  template: `
    <app-auth-frame
      [heading]="(state() === 'bad_link' ? 'confirm.badLink' : 'confirm.title') | transloco"
    >
      <div class="flex flex-col gap-5" aria-live="polite">
        @switch (state()) {
          @case ('working') {
            <p class="text-center">{{ 'common.loading' | transloco }}</p>
          }
          @case ('done') {
            <app-notice kind="success">{{ 'confirm.done' | transloco }}</app-notice>
            @if (session.isSignedIn()) {
              <a appButton [routerLink]="language.home()">{{ 'confirm.goOn' | transloco }}</a>
            } @else {
              <a appButton [routerLink]="language.home().concat('sign-in')">{{
                'signIn.submit' | transloco
              }}</a>
            }
          }
          @case ('bad_link') {
            <p class="text-center">{{ 'confirm.badLinkText' | transloco }}</p>
            <a appButton [routerLink]="language.home().concat('sign-in')">{{
              'signIn.submit' | transloco
            }}</a>
          }
          @case ('failed') {
            <app-notice kind="danger">{{ problem() }}</app-notice>
            <button appButton type="button" (click)="confirm()">
              {{ 'common.retry' | transloco }}
            </button>
          }
        }
      </div>
    </app-auth-frame>
  `,
})
export class ConfirmEmailPage {
  private readonly api = inject(Api);
  protected readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  protected readonly session = inject(Session);
  protected readonly state = signal<'working' | 'done' | 'bad_link' | 'failed'>('working');
  protected readonly problem = signal('');
  private readonly token = takeLinkToken();

  constructor() {
    inject(Head).setTitle('confirm.title', { isPublic: false });
    // In the browser only: a page that is merely looked at by a mail scanner confirms nothing.
    afterNextRender(() => void this.confirm());
  }

  protected async confirm(): Promise<void> {
    if (!this.token) {
      this.state.set('bad_link');
      return;
    }
    this.state.set('working');
    try {
      await this.api.run('POST', '/auth/confirm-email', { token: this.token });
      this.state.set('done');
      if (this.session.isSignedIn()) this.session.set(await this.api.get('/me', accountSchema));
    } catch (error) {
      const problem = problemOf(error);
      this.problem.set(this.problems.of(problem));
      const isBad = problem.code === IDENTITY_PROBLEM_CODES.invalidToken;
      this.state.set(isBad ? 'bad_link' : 'failed');
    }
  }
}
