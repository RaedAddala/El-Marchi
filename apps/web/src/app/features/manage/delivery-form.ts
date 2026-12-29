import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { form, FormField, required, validateStandardSchema } from '@angular/forms/signals';
import { cityNameSchema, type ShippingTerms, shippingTermsSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { injectSending } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { Places } from '../../core/places';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Notice } from '../../ui/notice';
import { amountText } from './amount';
import { RegionField } from '../../core/region-field';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-delivery-form',
  imports: [Button, Control, Field, FormField, FormProblem, Notice, RegionField, TranslocoPipe],
  template: `
    @if (loadProblem(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (!isReady()) {
      <div class="skeleton h-96"></div>
    } @else {
      <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
        <app-form-problem [text]="sending.problem()" />
        @if (isMissing()) {
          <app-notice kind="danger">{{ 'manage.delivery.missing' | transloco }}</app-notice>
        }
        <app-region-field [label]="'manage.delivery.region' | transloco" [region]="form.region" />
        <app-field [label]="'manage.delivery.city' | transloco">
          <input autocomplete="off" dir="auto" [formField]="form.city" />
        </app-field>
        <app-field
          [label]="'manage.delivery.cityFee' | transloco: { currency: formats.currency() }"
        >
          <input inputmode="decimal" dir="ltr" autocomplete="off" [formField]="form.cityFee" />
        </app-field>
        <app-field
          [label]="'manage.delivery.regionFee' | transloco: { currency: formats.currency() }"
        >
          <input inputmode="decimal" dir="ltr" autocomplete="off" [formField]="form.regionFee" />
        </app-field>
        <app-field
          [label]="'manage.delivery.countryFee' | transloco: { currency: formats.currency() }"
          [hint]="'manage.delivery.countryHint' | transloco"
        >
          <input inputmode="decimal" dir="ltr" autocomplete="off" [formField]="form.countryFee" />
        </app-field>
        <button appButton type="submit" [busy]="form().submitting()" class="self-start">
          {{ 'common.save' | transloco }}
        </button>
      </form>
    }
  `,
})
export class DeliveryForm {
  readonly sellerId = input.required<string>();
  private readonly api = inject(Api);
  protected readonly formats = inject(Formats);
  private readonly places = inject(Places);

  private readonly answer = apiResource(shippingTermsSchema, () => ({
    path: `/sellers/${this.sellerId()}/shipping`,
  }));
  private readonly terms = linkedSignal(() => this.answer.value());
  protected readonly isMissing = computed(() => this.answer.problem()?.isNotFound && !this.terms());
  protected readonly loadProblem = computed(() =>
    this.answer.problem()?.isNotFound ? '' : this.answer.problemText(),
  );
  protected readonly isReady = computed(() => this.terms() ?? this.isMissing());

  protected readonly sending = injectSending();
  private readonly draft = linkedSignal(() => this.draftOf(this.terms()));
  protected readonly form = form(
    this.draft,
    (path) => {
      const amount = amountText(this.formats);
      validateStandardSchema(
        path,
        z.object({
          region: z.string(),
          city: cityNameSchema,
          cityFee: amount,
          regionFee: amount,
          countryFee: z.union([z.literal(''), amount]),
        }),
      );
      required(path.region, { when: () => this.places.regions().length > 0 });
    },
    { name: 'delivery' },
  );

  protected async save(event: Event): Promise<void> {
    await this.sending.send(
      event,
      this.form,
      async (typed) => {
        const amountOf = (text: string) => this.formats.toMinor(text) ?? 0;
        const terms = {
          region: typed.region || null,
          city: typed.city.trim(),
          cityFee: amountOf(typed.cityFee),
          regionFee: amountOf(typed.regionFee),
          countryFee: typed.countryFee.trim() ? amountOf(typed.countryFee) : null,
        };
        const path = `/sellers/${this.sellerId()}/shipping` as const;
        this.terms.set(await this.api.send('PATCH', path, terms, shippingTermsSchema));
      },
      'common.saved',
    );
  }

  private draftOf(terms: ShippingTerms | undefined) {
    const textOf = (amount: number | null | undefined) =>
      typeof amount === 'number' ? this.formats.fromMinor(amount) : '';
    return {
      region: terms?.region ?? '',
      city: terms?.city ?? '',
      cityFee: textOf(terms?.cityFee),
      regionFee: textOf(terms?.regionFee),
      countryFee: textOf(terms?.countryFee),
    };
  }
}
