import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { accountSchema, changeEmailSchema, changePasswordSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Reveal } from '../../core/reveal';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Switch } from '../../ui/switch';
import { Control, Field } from '../../ui/field';
import { Toasts } from '../../ui/toast';

@Component({
  selector: 'app-security-page',
  imports: [Badge, Button, FormField, Notice, Reveal, Switch, Control, Field, TranslocoPipe],
  templateUrl: './security-page.html',
})
export class SecurityPage {
  private readonly api = inject(Api);
  protected readonly config = inject(StoreConfigStore);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly session = inject(Session);

  protected readonly emailProblem = signal('');
  protected readonly passwordProblem = signal('');
  protected readonly pending = signal('');
  protected readonly isChangingCodes = signal(false);

  protected readonly codes = computed((): 'unavailable' | 'chosen' | 'required' => {
    const { twoFactor } = this.config.value();
    if (twoFactor === 'off') return 'unavailable';
    return twoFactor === 'required' && this.session.isStaff() ? 'required' : 'chosen';
  });

  protected readonly emailForm = form(
    signal({ newEmail: '' }),
    (path) => {
      validateStandardSchema(path, changeEmailSchema);
    },
    { name: 'email' },
  );
  protected readonly passwordForm = form(
    signal({ newPassword: '' }),
    (path) => {
      validateStandardSchema(path, changePasswordSchema);
    },
    { name: 'password' },
  );

  protected async changeEmail(event: Event): Promise<void> {
    event.preventDefault();
    this.emailProblem.set('');
    const problem = await sendForm(this.emailForm, async (value) => {
      await this.api.run('POST', '/me/email', value);
      this.pending.set(value.newEmail);
    });
    if (problem) this.emailProblem.set(this.problems.of(problem));
    else if (this.emailForm().valid()) this.emailForm().reset({ newEmail: '' });
  }

  protected async changePassword(event: Event): Promise<void> {
    event.preventDefault();
    this.passwordProblem.set('');
    const problem = await sendForm(this.passwordForm, async (value) => {
      await this.api.run('POST', '/auth/password', value);
      this.toasts.show('success', this.texts.translate('security.passwordChanged'));
    });
    if (problem) this.passwordProblem.set(this.problems.of(problem));
    else if (this.passwordForm().valid()) this.passwordForm().reset({ newPassword: '' });
  }

  protected async sendLink(email: string): Promise<void> {
    try {
      await this.api.run('POST', '/me/email/verification');
      this.toasts.show('success', this.texts.translate('security.linkSent', { email }));
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    }
  }

  protected async setCodes(control: Switch, enabled: boolean): Promise<void> {
    if (this.isChangingCodes()) return;
    this.isChangingCodes.set(true);
    try {
      const account = await this.api.send('POST', '/me/two-factor', { enabled }, accountSchema);
      this.session.set(account);
      this.toasts.show('success', this.texts.translate('common.saved'));
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
      control.checked.set(!enabled);
    } finally {
      this.isChangingCodes.set(false);
    }
  }
}
