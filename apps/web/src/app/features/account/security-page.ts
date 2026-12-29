import { Component, computed, inject, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { accountSchema, changeEmailSchema, changePasswordSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { injectActing } from '../../core/act';
import { injectSending, schemaForm } from '../../core/forms';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Password } from '../../core/password';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-security-page',
  imports: [Badge, Button, Control, Field, FormField, FormProblem, Notice, Password, TranslocoPipe],
  templateUrl: './security-page.html',
})
export default class SecurityPage {
  private readonly api = inject(Api);
  protected readonly config = inject(StoreConfigStore);
  protected readonly session = inject(Session);

  protected readonly emailing = injectSending();
  protected readonly changing = injectSending();
  protected readonly pending = signal('');
  protected readonly acting = injectActing();

  protected readonly codes = computed((): 'unavailable' | 'chosen' | 'required' => {
    const { twoFactor } = this.config.value();
    if (twoFactor === 'off') return 'unavailable';
    return twoFactor === 'required' && this.session.isStaff() ? 'required' : 'chosen';
  });

  protected readonly emailForm = schemaForm(signal({ newEmail: '' }), changeEmailSchema, 'email');
  protected readonly passwordForm = schemaForm(
    signal({ newPassword: '' }),
    changePasswordSchema,
    'password',
  );

  protected async changeEmail(event: Event): Promise<void> {
    await this.emailing.send(event, this.emailForm, async (value) => {
      await this.api.run('POST', '/me/email', value);
      this.pending.set(value.newEmail);
      this.emailForm().reset({ newEmail: '' });
    });
  }

  protected async changePassword(event: Event): Promise<void> {
    await this.changing.send(
      event,
      this.passwordForm,
      async (value) => {
        await this.api.run('POST', '/auth/password', value);
        this.passwordForm().reset({ newPassword: '' });
      },
      'security.passwordChanged',
    );
  }

  protected async sendLink(email: string): Promise<void> {
    const work = () => this.api.run('POST', '/me/email/verification');
    await this.acting.run(work, 'security.linkSent', { email });
  }

  protected async setCodes(control: HTMLInputElement): Promise<void> {
    const enabled = control.checked;
    const isDone = await this.acting.run(async () => {
      this.session.set(await this.api.send('POST', '/me/two-factor', { enabled }, accountSchema));
    });
    if (!isDone) control.checked = !enabled;
  }
}
