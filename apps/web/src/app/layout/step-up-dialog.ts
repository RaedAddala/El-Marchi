import { Component, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { confirmPasswordSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../core/api/api';
import { StepUp } from '../core/api/step-up';
import { sendForm } from '../core/forms';
import { ProblemTexts } from '../core/i18n/problem-texts';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Notice } from '../ui/notice';
import { TextField } from '../ui/text-field';

@Component({
  selector: 'app-step-up-dialog',
  imports: [Button, Dialog, FormField, Notice, TextField, TranslocoPipe],
  template: `
    <app-dialog
      [open]="stepUp.isAsked()"
      (openChange)="$event || finish(false)"
      [heading]="'stepUp.title' | transloco"
      [closeLabel]="'common.close' | transloco"
    >
      <p class="pb-4">{{ 'stepUp.text' | transloco }}</p>
      <form novalidate (submit)="confirm($event)" class="flex flex-col gap-4">
        @if (problem(); as text) {
          <app-notice kind="danger">{{ text }}</app-notice>
        }
        <app-text-field
          type="password"
          autocomplete="current-password"
          [label]="'fields.password' | transloco"
          [formField]="form.password"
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
  private readonly api = inject(Api);
  private readonly texts = inject(ProblemTexts);
  protected readonly problem = signal('');
  protected readonly form = form(signal({ password: '' }), (path) => {
    validateStandardSchema(path, confirmPasswordSchema);
  });

  protected async confirm(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (value) => {
      await this.api.run('POST', '/auth/confirm-password', value);
      this.finish(true);
    });
    if (problem) this.problem.set(this.texts.of(problem));
  }

  protected finish(isConfirmed: boolean): void {
    this.form().reset({ password: '' });
    this.problem.set('');
    this.stepUp.finish(isConfirmed);
  }
}
