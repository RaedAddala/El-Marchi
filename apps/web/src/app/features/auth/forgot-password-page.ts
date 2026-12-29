import { Component, inject, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { requestPasswordResetSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-forgot-password-page',
  imports: [
    AuthFrame,
    Button,
    Control,
    Field,
    FormField,
    FormProblem,
    Notice,
    RouterLink,
    TranslocoPipe,
  ],
  template: `
    <app-auth-frame [heading]="'forgot.title' | transloco">
      @if (!config.value().mailEnabled) {
        <app-notice>{{ 'forgot.noMail' | transloco }}</app-notice>
      } @else if (sentTo()) {
        <app-notice kind="success">{{ 'forgot.sent' | transloco: { email: sentTo() } }}</app-notice>
      } @else {
        <p class="pb-5 text-center">{{ 'forgot.text' | transloco }}</p>
        <form method="post" novalidate (submit)="ask($event)" class="flex flex-col gap-5">
          <app-form-problem [text]="sending.problem()" />
          <app-field [label]="'fields.email' | transloco">
            <input type="email" autocomplete="username" dir="ltr" [formField]="form.email" />
          </app-field>
          <button appButton type="submit" [busy]="form().submitting()">
            {{ 'forgot.submit' | transloco }}
          </button>
        </form>
      }
      <p class="pt-5 text-center">
        <a [routerLink]="language.home().concat('sign-in')" class="link inline-block py-2">{{
          'forgot.back' | transloco
        }}</a>
      </p>
    </app-auth-frame>
  `,
})
export default class ForgotPasswordPage {
  private readonly api = inject(Api);
  protected readonly language = inject(Language);
  protected readonly config = inject(StoreConfigStore);
  protected readonly sentTo = signal('');
  protected readonly sending = injectSending();
  protected readonly form = schemaForm(signal({ email: '' }), requestPasswordResetSchema, 'forgot');

  constructor() {
    inject(Head).setTitle('forgot.title', { isPublic: false });
  }

  protected async ask(event: Event): Promise<void> {
    await this.sending.send(event, this.form, async (value) => {
      await this.api.run('POST', '/auth/forgot-password', value);
      this.sentTo.set(value.email);
    });
  }
}
