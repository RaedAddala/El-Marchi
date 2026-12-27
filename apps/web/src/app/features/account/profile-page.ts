import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { accountSchema, personNameSchema, phoneSchema } from '@el-marchi/contracts';
import { findLocale } from '@el-marchi/i18n';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Notice } from '../../ui/notice';
import { Control, Field } from '../../ui/field';
import { Toasts } from '../../ui/toast';

/** People write a phone number with spaces, dots and brackets; the API takes none of them. */
const bare = (phone: string): string => phone.replace(/[\s().-]/g, '');

const profileSchema = z.object({
  name: personNameSchema,
  phone: z.pipe(z.string().check(z.overwrite(bare)), z.union([z.literal(''), phoneSchema])),
  birthDate: z.union([z.literal(''), z.iso.date()]),
  locale: z.string(),
});

@Component({
  selector: 'app-profile-page',
  imports: [Button, Dialog, FormField, Notice, Control, Field, TranslocoPipe],
  template: `
    <h2 class="pb-6 text-part">{{ 'profile.title' | transloco }}</h2>
    <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
      @if (problem(); as text) {
        <app-notice kind="danger">{{ text }}</app-notice>
      }
      <app-field [label]="'fields.name' | transloco">
        <input autocomplete="name" [formField]="form.name" />
      </app-field>
      <app-field [label]="'fields.phone' | transloco" [hint]="'fields.phoneHint' | transloco">
        <input type="tel" autocomplete="tel" dir="ltr" [formField]="form.phone" />
      </app-field>
      <app-field
        [label]="'fields.birthDate' | transloco"
        [hint]="'fields.birthDateHint' | transloco"
      >
        <input type="date" autocomplete="bday" [formField]="form.birthDate" />
      </app-field>
      <app-field [label]="'fields.language' | transloco">
        <select [formField]="form.locale">
          @for (choice of languages(); track choice.value) {
            <option [value]="choice.value">{{ choice.text }}</option>
          }
        </select>
      </app-field>
      <button appButton type="submit" [busy]="form().submitting()" class="self-start">
        {{ 'common.save' | transloco }}
      </button>
    </form>

    <section class="mt-14 max-w-md border-t border-line pt-8">
      <h2 class="pb-3 text-lg">{{ 'privacy.title' | transloco }}</h2>
      <p class="pb-5 text-quiet">{{ 'privacy.text' | transloco }}</p>
      <div class="flex flex-wrap gap-3">
        <a appButton="secondary" href="/api/v1/me/export" download="el-marchi.json">{{
          'privacy.download' | transloco
        }}</a>
        <button appButton="danger" type="button" (click)="isLeaving.set(true)">
          {{ 'privacy.delete' | transloco }}
        </button>
      </div>
    </section>
    <app-dialog
      [(open)]="isLeaving"
      [heading]="'privacy.deleteTitle' | transloco"
      [closeLabel]="'common.close' | transloco"
    >
      <p class="pb-6">{{ 'privacy.deleteText' | transloco }}</p>
      <button appButton="danger" type="button" [busy]="isDeleting()" (click)="deleteAccount()">
        {{ 'privacy.deleteForGood' | transloco }}
      </button>
    </app-dialog>
  `,
})
export class ProfilePage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly language = inject(Language);
  private readonly config = inject(StoreConfigStore);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);

  protected readonly problem = signal('');
  protected readonly isLeaving = signal(false);
  protected readonly isDeleting = signal(false);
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
    { name: 'profile' },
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

  protected async deleteAccount(): Promise<void> {
    this.isDeleting.set(true);
    try {
      await this.session.end('/me/delete', () => this.router.navigate(this.language.home()));
      this.toasts.show('success', this.texts.translate('privacy.deleted'));
    } catch (error) {
      this.isLeaving.set(false);
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    } finally {
      this.isDeleting.set(false);
    }
  }
}
