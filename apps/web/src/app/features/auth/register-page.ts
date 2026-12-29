import { Component, inject, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { signInResultSchema, signUpSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { Password } from '../../core/password';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-register-page',
  imports: [
    AuthFrame,
    Button,
    Control,
    Field,
    FormField,
    FormProblem,
    Password,
    RouterLink,
    TranslocoPipe,
  ],
  template: `
    @if (sentTo(); as email) {
      <app-auth-frame [heading]="'register.sentTitle' | transloco">
        <output class="block text-center">
          {{ 'register.sentText' | transloco: { email } }}
        </output>
      </app-auth-frame>
    } @else {
      <app-auth-frame [heading]="'register.title' | transloco">
        <form method="post" novalidate (submit)="register($event)" class="flex flex-col gap-5">
          <app-form-problem [text]="sending.problem()" />
          <app-field [label]="'fields.name' | transloco">
            <input autocomplete="name" [formField]="form.name" />
          </app-field>
          <app-field [label]="'fields.email' | transloco">
            <input type="email" autocomplete="username" dir="ltr" [formField]="form.email" />
          </app-field>
          <app-password [field]="form.password" [label]="'fields.password' | transloco" />
          <button appButton type="submit" [busy]="form().submitting()">
            {{ 'register.submit' | transloco }}
          </button>
        </form>
        <p class="pt-5 text-center">
          {{ 'register.have' | transloco }}
          <a [routerLink]="language.home().concat('sign-in')" class="link inline-block py-2">{{
            'signIn.submit' | transloco
          }}</a>
        </p>
      </app-auth-frame>
    }
  `,
})
export default class RegisterPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly language = inject(Language);

  protected readonly sentTo = signal('');
  protected readonly sending = injectSending();
  protected readonly form = schemaForm(
    signal({ name: '', email: '', password: '' }),
    signUpSchema,
    'register',
  );

  constructor() {
    inject(Head).setTitle('register.title');
  }

  protected async register(event: Event): Promise<void> {
    await this.sending.send(event, this.form, async (value) => {
      const { next, account } = await this.api.send(
        'POST',
        '/auth/signup',
        value,
        signInResultSchema,
      );
      if (next === 'confirm_email') {
        this.sentTo.set(value.email);
        return;
      }
      this.session.set(account);
      await this.router.navigate(this.language.home());
    });
  }
}
