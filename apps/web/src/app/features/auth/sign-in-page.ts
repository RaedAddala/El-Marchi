import { Component, inject, input, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import {
  IDENTITY_PROBLEM_CODES,
  signInResultSchema,
  signInSchema,
  type SignInResult,
  verifyCodeSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api } from '../../core/api/api';
import { injectActing } from '../../core/act';
import { injectSending, schemaForm } from '../../core/forms';
import { safeReturn } from '../../core/guards';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { Password } from '../../core/password';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { AuthFrame } from './auth-frame';
import { FormProblem } from '../../ui/form-problem';

const bare = (code: string): string => code.replace(/\s/g, '');
const typedCodeSchema = z.object({
  code: z.pipe(z.string().check(z.overwrite(bare)), verifyCodeSchema.shape.code),
});

@Component({
  selector: 'app-sign-in-page',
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
  templateUrl: './sign-in-page.html',
})
export default class SignInPage {
  readonly returnTo = input<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly language = inject(Language);

  protected readonly step = signal<'password' | 'code'>('password');
  protected readonly sending = injectSending();
  private readonly acting = injectActing();
  protected readonly passwordForm = schemaForm(
    signal({ email: '', password: '' }),
    signInSchema,
    'sign-in',
  );
  protected readonly codeForm = schemaForm(signal({ code: '' }), typedCodeSchema, 'code');

  constructor() {
    inject(Head).setTitle('signIn.submit', { isPublic: false });
  }

  protected async signIn(event: Event): Promise<void> {
    await this.sending.send(event, this.passwordForm, async (value) => {
      await this.goOn(await this.api.send('POST', '/auth/login', value, signInResultSchema));
    });
  }

  protected async enterCode(event: Event): Promise<void> {
    const problem = await this.sending.send(event, this.codeForm, async ({ code }) => {
      const value = { code: bare(code) };
      const path = '/auth/two-factor/verify';
      await this.goOn(await this.api.send('POST', path, value, signInResultSchema));
    });
    if (problem?.code === IDENTITY_PROBLEM_CODES.challengeExpired) this.startAgain();
  }

  protected async resend(): Promise<void> {
    await this.acting.run(() => this.api.run('POST', '/auth/two-factor/resend'), 'signIn.resent');
  }

  protected startAgain(): void {
    this.codeForm().reset({ code: '' });
    this.passwordForm.password().reset('');
    this.step.set('password');
  }

  private async goOn({ next, account }: SignInResult): Promise<void> {
    if (next === 'enter_code') {
      this.step.set('code');
      return;
    }
    this.session.set(account);
    await this.router.navigateByUrl(safeReturn(this.returnTo(), this.language.code()));
  }
}
