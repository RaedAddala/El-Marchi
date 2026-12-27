import { Component, inject, input, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import {
  IDENTITY_PROBLEM_CODES,
  signInResultSchema,
  signInSchema,
  type SignInResult,
  verifyCodeSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api } from '../../core/api/api';
import { type ApiProblem, problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { safeReturn } from '../../core/guards';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { Reveal } from '../../core/reveal';
import { Button } from '../../ui/button';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { Toasts } from '../../ui/toast';
import { AuthFrame } from './auth-frame';

/** Copied from a mail, a code often brings spaces along. */
const bare = (code: string): string => code.replace(/\s/g, '');
const typedCodeSchema = z.object({
  code: z.pipe(z.string().check(z.overwrite(bare)), verifyCodeSchema.shape.code),
});

@Component({
  selector: 'app-sign-in-page',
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
  templateUrl: './sign-in-page.html',
})
export class SignInPage {
  readonly returnTo = input<string>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);

  protected readonly step = signal<'password' | 'code'>('password');
  protected readonly problem = signal('');
  protected readonly passwordForm = form(
    signal({ email: '', password: '' }),
    (path) => {
      validateStandardSchema(path, signInSchema);
    },
    { name: 'sign-in' },
  );
  protected readonly codeForm = form(
    signal({ code: '' }),
    (path) => {
      validateStandardSchema(path, typedCodeSchema);
    },
    { name: 'code' },
  );

  constructor() {
    inject(Head).setTitle('signIn.submit', { isPublic: false });
  }

  protected async signIn(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    this.tell(
      await sendForm(this.passwordForm, async (value) => {
        await this.goOn(await this.api.send('POST', '/auth/login', value, signInResultSchema));
      }),
    );
  }

  protected async enterCode(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.codeForm, async ({ code }) => {
      const value = { code: bare(code) };
      const path = '/auth/two-factor/verify';
      await this.goOn(await this.api.send('POST', path, value, signInResultSchema));
    });
    if (problem?.code === IDENTITY_PROBLEM_CODES.challengeExpired) this.startAgain();
    this.tell(problem);
  }

  protected async resend(): Promise<void> {
    this.problem.set('');
    try {
      await this.api.run('POST', '/auth/two-factor/resend');
      this.toasts.show('success', this.texts.translate('signIn.resent'));
    } catch (error) {
      this.tell(problemOf(error));
    }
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

  private tell(problem: ApiProblem | undefined): void {
    if (problem) this.problem.set(this.problems.of(problem));
  }
}
