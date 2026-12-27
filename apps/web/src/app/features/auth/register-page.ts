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
import { Button } from '../../ui/button';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { TextField } from '../../ui/text-field';
import { AuthFrame } from './auth-frame';

@Component({
  selector: 'app-register-page',
  imports: [AuthFrame, Button, FormField, Link, Notice, RouterLink, TextField, TranslocoPipe],
  template: `
    @if (sentTo(); as email) {
      <app-auth-frame [heading]="'register.sentTitle' | transloco">
        <p role="status" class="text-center">
          {{ 'register.sentText' | transloco: { email } }}
        </p>
      </app-auth-frame>
    } @else {
      <app-auth-frame [heading]="'register.title' | transloco">
        <form novalidate (submit)="register($event)" class="flex flex-col gap-5">
          @if (problem(); as text) {
            <app-notice kind="danger">{{ text }}</app-notice>
          }
          <app-text-field
            autocomplete="name"
            [label]="'fields.name' | transloco"
            [formField]="form.name"
          />
          <app-text-field
            type="email"
            autocomplete="username"
            direction="ltr"
            [label]="'fields.email' | transloco"
            [formField]="form.email"
          />
          <app-text-field
            type="password"
            autocomplete="new-password"
            direction="ltr"
            [label]="'fields.password' | transloco"
            [hint]="'fields.passwordHint' | transloco"
            [formField]="form.password"
          />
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
  protected readonly form = form(signal({ name: '', email: '', password: '' }), (path) => {
    validateStandardSchema(path, signUpSchema);
  });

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
