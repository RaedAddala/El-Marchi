import { afterNextRender, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IDENTITY_PROBLEM_CODES, resetPasswordSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { Password } from '../../core/password';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { AuthFrame } from './auth-frame';
import { takeLinkToken } from './link-token';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-reset-password-page',
  imports: [AuthFrame, Button, FormProblem, Password, Notice, RouterLink, TranslocoPipe],
  template: `
    <app-auth-frame
      [heading]="(state() === 'bad_link' ? 'confirm.badLink' : 'reset.title') | transloco"
    >
      <div class="flex flex-col gap-5">
        @switch (state()) {
          @case ('asking') {
            <form method="post" novalidate (submit)="reset($event)" class="flex flex-col gap-5">
              <app-form-problem [text]="sending.problem()" />
              <app-password [label]="'fields.newPassword' | transloco" [field]="form.newPassword" />
              <button appButton type="submit" [busy]="form().submitting()">
                {{ 'reset.submit' | transloco }}
              </button>
            </form>
          }
          @case ('done') {
            <app-notice kind="success">{{ 'reset.done' | transloco }}</app-notice>
            <a appButton [routerLink]="language.home().concat('sign-in')">{{
              'signIn.submit' | transloco
            }}</a>
          }
          @case ('bad_link') {
            <p class="text-center">{{ 'reset.badLinkText' | transloco }}</p>
            <a appButton [routerLink]="language.home().concat('forgot-password')">{{
              'reset.askAgain' | transloco
            }}</a>
          }
        }
      </div>
    </app-auth-frame>
  `,
})
export default class ResetPasswordPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  protected readonly language = inject(Language);
  protected readonly state = signal<'asking' | 'done' | 'bad_link'>('asking');
  protected readonly sending = injectSending();
  protected readonly form = schemaForm(
    signal({ token: takeLinkToken(), newPassword: '' }),
    resetPasswordSchema,
    'reset',
  );

  constructor() {
    inject(Head).setTitle('reset.title', { isPublic: false });
    afterNextRender(() => {
      if (!this.form.token().value()) this.state.set('bad_link');
    });
  }

  protected async reset(event: Event): Promise<void> {
    const problem = await this.sending.send(event, this.form, async (value) => {
      await this.api.run('POST', '/auth/reset-password', value);
      this.session.set(null);
      this.state.set('done');
    });
    if (problem?.code === IDENTITY_PROBLEM_CODES.invalidToken) this.state.set('bad_link');
  }
}
