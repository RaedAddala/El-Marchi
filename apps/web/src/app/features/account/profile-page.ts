import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { accountSchema, personNameSchema, phoneSchema } from '@el-marchi/contracts';
import { findLocale } from '@el-marchi/i18n';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod';
import { Api } from '../../core/api/api';
import { sendForm } from '../../core/forms';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { SelectField } from '../../ui/select-field';
import { TextField } from '../../ui/text-field';
import { Toasts } from '../../ui/toast';

/** People write a phone number with spaces, dots and brackets; the API takes none of them. */
const bare = (phone: string): string => phone.replace(/[\s().-]/g, '');

const profileSchema = z.object({
  name: personNameSchema,
  phone: z
    .string()
    .transform(bare)
    .pipe(z.union([z.literal(''), phoneSchema])),
  birthDate: z.union([z.literal(''), z.iso.date()]),
  locale: z.string(),
});

@Component({
  selector: 'app-profile-page',
  imports: [Button, FormField, Notice, SelectField, TextField, TranslocoPipe],
  template: `
    <h2 class="pb-6 text-[1.75rem]">{{ 'profile.title' | transloco }}</h2>
    <form novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
      @if (problem(); as text) {
        <app-notice kind="danger">{{ text }}</app-notice>
      }
      <app-text-field
        autocomplete="name"
        [label]="'fields.name' | transloco"
        [formField]="form.name"
      />
      <app-text-field
        type="tel"
        autocomplete="tel"
        direction="ltr"
        [label]="'fields.phone' | transloco"
        [hint]="'fields.phoneHint' | transloco"
        [formField]="form.phone"
      />
      <app-text-field
        type="date"
        autocomplete="bday"
        [label]="'fields.birthDate' | transloco"
        [hint]="'fields.birthDateHint' | transloco"
        [formField]="form.birthDate"
      />
      <app-select-field
        [label]="'fields.language' | transloco"
        [choices]="languages()"
        [formField]="form.locale"
      />
      <button appButton type="submit" [busy]="form().submitting()" class="self-start">
        {{ 'common.save' | transloco }}
      </button>
    </form>
  `,
})
export class ProfilePage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly config = inject(StoreConfigStore);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);

  protected readonly problem = signal('');
  protected readonly languages = computed(() =>
    this.config.value().locales.map((value) => ({ value, text: findLocale(value)?.name ?? value })),
  );
  protected readonly form = form(
    signal({
      name: this.session.account()?.name ?? '',
      phone: this.session.account()?.phone ?? '',
      birthDate: this.session.account()?.birthDate ?? '',
      locale: this.session.account()?.locale ?? '',
    }),
    (path) => {
      validateStandardSchema(path, profileSchema);
    },
  );

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (value) => {
      const change = {
        ...value,
        phone: bare(value.phone) || null,
        birthDate: value.birthDate || null,
      };
      this.session.set(await this.api.send('PATCH', '/me', change, accountSchema));
      this.toasts.show('success', this.texts.translate('common.saved'));
    });
    if (problem) this.problem.set(this.problems.of(problem));
  }
}
