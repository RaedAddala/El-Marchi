import { Component, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { signInResultSchema, signUpSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { sendForm } from '../../core/forms';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { Reveal } from '../../core/reveal';
import { Button } from '../../ui/button';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';

@Component({
  selector: 'app-register-page',
  imports: [
    AuthFrame,
    Button,
    FormField,
    Link,
    Notice,
    Reveal,
    RouterLink,
    Control,
    Field,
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
          @if (problem(); as text) {
            <app-notice kind="danger">{{ text }}</app-notice>
          }
          <app-field [label]="'fields.name' | transloco">
            <input autocomplete="name" [formField]="form.name" />
          </app-field>
          <app-field [label]="'fields.email' | transloco">
            <input type="email" autocomplete="username" dir="ltr" [formField]="form.email" />
          </app-field>
          <app-field
            [label]="'fields.password' | transloco"
            [hint]="'fields.passwordHint' | transloco"
          >
            <input
              #secret
              type="password"
              autocomplete="new-password"
              dir="ltr"
              [formField]="form.password"
              class="pe-12"
            />
            <app-reveal [field]="secret" />
          </app-field>
          <button appButton type="submit" [busy]="form().submitting()">
            {{ 'register.submit' | transloco }}
          </button>
        </form>
        <p class="pt-5 text-center">
          {{ 'register.have' | transloco }}
          <a appLink [routerLink]="language.home().concat('sign-in')" class="inline-block py-2">{{
            'signIn.submit' | transloco
          }}</a>
        </p>
      </app-auth-frame>
    }
  `,
})
export class RegisterPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);

  protected readonly sentTo = signal('');
  protected readonly problem = signal('');
  protected readonly form = form(
    signal({ name: '', email: '', password: '' }),
    (path) => {
      validateStandardSchema(path, signUpSchema);
    },
    { name: 'register' },
  );

  constructor() {
    inject(Head).setTitle('register.title');
  }

  protected async register(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (value) => {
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
    if (problem) this.problem.set(this.problems.of(problem));
  }
}
