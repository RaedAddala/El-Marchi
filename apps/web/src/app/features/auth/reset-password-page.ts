import { afterNextRender, Component, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { IDENTITY_PROBLEM_CODES, resetPasswordSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { sendForm } from '../../core/forms';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { Reveal } from '../../core/reveal';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';
import { takeLinkToken } from './link-token';

@Component({
  selector: 'app-reset-password-page',
  imports: [
    AuthFrame,
    Button,
    FormField,
    Notice,
    Reveal,
    RouterLink,
    Control,
    Field,
    TranslocoPipe,
  ],
  template: `
    <app-auth-frame
      [heading]="(state() === 'bad_link' ? 'confirm.badLink' : 'reset.title') | transloco"
    >
      <div class="flex flex-col gap-5">
        @switch (state()) {
          @case ('asking') {
            <form method="post" novalidate (submit)="reset($event)" class="flex flex-col gap-5">
              @if (problem(); as text) {
                <app-notice kind="danger">{{ text }}</app-notice>
              }
              <app-field
                [label]="'fields.newPassword' | transloco"
                [hint]="'fields.passwordHint' | transloco"
              >
                <input
                  #secret
                  type="password"
                  autocomplete="new-password"
                  dir="ltr"
                  [formField]="form.newPassword"
                  class="pe-12"
                />
                <app-reveal [field]="secret" />
              </app-field>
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
export class ResetPasswordPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  protected readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  protected readonly state = signal<'asking' | 'done' | 'bad_link'>('asking');
  protected readonly problem = signal('');
  protected readonly form = form(
    signal({ token: takeLinkToken(), newPassword: '' }),
    (path) => {
      validateStandardSchema(path, resetPasswordSchema);
    },
    { name: 'reset' },
  );

  constructor() {
    inject(Head).setTitle('reset.title', { isPublic: false });
    afterNextRender(() => {
      if (!this.form.token().value()) this.state.set('bad_link');
    });
  }

  protected async reset(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (value) => {
      await this.api.run('POST', '/auth/reset-password', value);
      // The API has ended every session of the account, this one too.
      this.session.set(null);
      this.state.set('done');
    });
    if (problem?.code === IDENTITY_PROBLEM_CODES.invalidToken) this.state.set('bad_link');
    else if (problem) this.problem.set(this.problems.of(problem));
  }
}
