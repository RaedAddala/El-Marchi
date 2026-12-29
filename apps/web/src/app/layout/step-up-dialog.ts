import { Component, inject, signal } from '@angular/core';
import { confirmPasswordSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../core/api/api';
import { StepUp } from '../core/api/step-up';
import { injectSending, schemaForm } from '../core/forms';
import { Password } from '../core/password';
import { Button } from '../ui/button';
import { Session } from '../core/session';
import { Dialog } from '../ui/dialog';
import { FormProblem } from '../ui/form-problem';

@Component({
  selector: 'app-step-up-dialog',
  imports: [Button, Dialog, FormProblem, Password, TranslocoPipe],
  template: `
    <app-dialog
      [open]="stepUp.isAsked()"
      (openChange)="$event || finish(false)"
      [heading]="'stepUp.title' | transloco"
      [closeLabel]="'common.close' | transloco"
    >
      <p class="pb-4">{{ 'stepUp.text' | transloco }}</p>
      <form method="post" novalidate (submit)="confirm($event)" class="flex flex-col gap-4">
        <app-form-problem [text]="sending.problem()" />
        <app-password
          [label]="'fields.password' | transloco"
          [field]="form.password"
          autocomplete="current-password"
          [username]="session.account()?.email ?? ''"
        />
        <button appButton type="submit" [busy]="form().submitting()">
          {{ 'stepUp.confirm' | transloco }}
        </button>
      </form>
    </app-dialog>
  `,
})
export class StepUpDialog {
  protected readonly stepUp = inject(StepUp);
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  protected readonly sending = injectSending();
  protected readonly form = schemaForm(signal({ password: '' }), confirmPasswordSchema, 'confirm');

  protected async confirm(event: Event): Promise<void> {
    await this.sending.send(event, this.form, async (value) => {
      await this.api.run('POST', '/auth/confirm-password', value);
      this.finish(true);
    });
  }

  protected finish(isConfirmed: boolean): void {
    this.form().reset({ password: '' });
    this.sending.problem.set('');
    this.stepUp.finish(isConfirmed);
  }
}
