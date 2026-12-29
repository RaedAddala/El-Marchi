import { Component, computed, inject, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { accountSchema, personNameSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { injectActing } from '../../core/act';
import { Api } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Language, languageName } from '../../core/i18n/language';
import { barePhone, typedPhoneSchema } from '../../core/phone';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Control, Field } from '../../ui/field';
import { FormProblem } from '../../ui/form-problem';

const profileSchema = z.object({
  name: personNameSchema,
  phone: z.union([z.literal(''), typedPhoneSchema]),
  birthDate: z.union([z.literal(''), z.iso.date()]),
  locale: z.string(),
});

@Component({
  selector: 'app-profile-page',
  imports: [Button, Control, Dialog, Field, FormField, FormProblem, TranslocoPipe],
  template: `
    <h2 class="pb-6 text-part">{{ 'profile.title' | transloco }}</h2>
    <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
      <app-form-problem [text]="sending.problem()" />
      <app-field [label]="'fields.name' | transloco">
        <input autocomplete="name" [formField]="form.name" />
      </app-field>
      <app-field [label]="'fields.phone' | transloco" [hint]="'fields.phoneHint' | transloco">
        <input type="tel" autocomplete="tel" dir="ltr" [formField]="form.phone" />
      </app-field>
      <app-field [label]="'fields.birthDate' | transloco" [hint]="'address.optional' | transloco">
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
      <button appButton="danger" type="button" [busy]="acting.isBusy()" (click)="deleteAccount()">
        {{ 'privacy.deleteForGood' | transloco }}
      </button>
    </app-dialog>
  `,
})
export default class ProfilePage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly language = inject(Language);
  private readonly config = inject(StoreConfigStore);

  protected readonly sending = injectSending();
  protected readonly isLeaving = signal(false);
  protected readonly acting = injectActing();
  protected readonly languages = computed(() =>
    this.config.value().locales.map((value) => ({ value, text: languageName(value) })),
  );
  protected readonly form = schemaForm(
    signal({
      name: this.session.account()?.name ?? '',
      phone: this.session.account()?.phone ?? '',
      birthDate: this.session.account()?.birthDate ?? '',
      locale: this.session.account()?.locale ?? '',
    }),
    profileSchema,
    'profile',
  );

  protected async save(event: Event): Promise<void> {
    await this.sending.send(
      event,
      this.form,
      async (value) => {
        const change = {
          ...value,
          phone: barePhone(value.phone) || null,
          birthDate: value.birthDate || null,
        };
        this.session.set(await this.api.send('PATCH', '/me', change, accountSchema));
      },
      'common.saved',
    );
  }

  protected async deleteAccount(): Promise<void> {
    const leave = () => this.router.navigate(this.language.home());
    await this.acting.run(() => this.session.end('/me/delete', leave), 'privacy.deleted');
    this.isLeaving.set(false);
  }
}
