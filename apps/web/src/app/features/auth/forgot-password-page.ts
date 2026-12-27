import { Component, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { requestPasswordResetSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { sendForm } from '../../core/forms';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';

@Component({
  selector: 'app-forgot-password-page',
  imports: [AuthFrame, Button, FormField, Link, Notice, RouterLink, Control, Field, TranslocoPipe],
  template: `
    <app-auth-frame [heading]="'forgot.title' | transloco">
      @if (!config.value().mailEnabled) {
        <app-notice>{{ 'forgot.noMail' | transloco }}</app-notice>
      } @else if (sentTo()) {
        <app-notice kind="success">{{ 'forgot.sent' | transloco: { email: sentTo() } }}</app-notice>
      } @else {
        <p class="pb-5 text-center">{{ 'forgot.text' | transloco }}</p>
        <form method="post" novalidate (submit)="ask($event)" class="flex flex-col gap-5">
          @if (problem(); as text) {
            <app-notice kind="danger">{{ text }}</app-notice>
          }
          <app-field [label]="'fields.email' | transloco">
            <input type="email" autocomplete="username" dir="ltr" [formField]="form.email" />
          </app-field>
          <button appButton type="submit" [busy]="form().submitting()">
            {{ 'forgot.submit' | transloco }}
          </button>
        </form>
      }
      <p class="pt-5 text-center">
        <a appLink [routerLink]="language.home().concat('sign-in')" class="inline-block py-2">{{
          'forgot.back' | transloco
        }}</a>
      </p>
    </app-auth-frame>
  `,
})
export class ForgotPasswordPage {
  private readonly api = inject(Api);
  protected readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  protected readonly config = inject(StoreConfigStore);
  protected readonly sentTo = signal('');
  protected readonly problem = signal('');
  protected readonly form = form(
    signal({ email: '' }),
    (path) => {
      validateStandardSchema(path, requestPasswordResetSchema);
    },
    { name: 'forgot' },
  );

  constructor() {
    inject(Head).setTitle('forgot.title', { isPublic: false });
  }

  protected async ask(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (value) => {
      await this.api.run('POST', '/auth/forgot-password', value);
      this.sentTo.set(value.email);
    });
    if (problem) this.problem.set(this.problems.of(problem));
  }
}
