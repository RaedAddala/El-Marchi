import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { form, FormField, required, validateStandardSchema } from '@angular/forms/signals';
import { cityNameSchema, type ShippingTerms, shippingTermsSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Places } from '../../core/places';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';
import { amountText } from './amount';

const EMPTY = { region: '', city: '', cityFee: '', regionFee: '', countryFee: '' };

/** Where a shop sends from, and what it asks for it. */
@Component({
  selector: 'app-delivery-form',
  imports: [Button, Control, Field, FormField, Notice, Skeleton, TranslocoPipe],
  template: `
    @if (loadProblem(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (!isReady()) {
      <app-skeleton class="h-96" />
    } @else {
      <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
        @if (problem(); as text) {
          <app-notice kind="danger">{{ text }}</app-notice>
        }
        @if (isMissing()) {
          <app-notice kind="danger">{{ 'manage.delivery.missing' | transloco }}</app-notice>
        }
        @if (places.regions().length > 0) {
          <app-field [label]="'manage.delivery.region' | transloco">
            <select [formField]="form.region">
              <option value="">{{ 'address.choose' | transloco }}</option>
              @for (region of places.regions(); track region.code) {
                <option [value]="region.code">{{ region.name }}</option>
              }
            </select>
          </app-field>
        }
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
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly formats = inject(Formats);
  protected readonly places = inject(Places);

  private readonly terms = apiResource(shippingTermsSchema, () => ({
    path: `/sellers/${this.sellerId()}/shipping`,
  }));
  private readonly loadError = computed(() => {
    const error = this.terms.error();
    return error && problemOf(error);
  });
  /** A shop that has not said it yet. */
  private readonly saved = signal(false);
  protected readonly isMissing = computed(() => this.loadError()?.isNotFound && !this.saved());
  protected readonly loadProblem = computed(() => {
    const error = this.loadError();
    return error && !error.isNotFound ? this.problems.of(error) : '';
  });
  protected readonly isReady = computed(
    () => this.terms.value() !== undefined || this.loadError()?.isNotFound,
  );

  protected readonly problem = signal('');
  private readonly draft = signal(EMPTY);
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

  constructor() {
    effect(() => {
      const terms = this.terms.value();
      if (terms) {
        untracked(() => {
          this.draft.set(this.draftOf(terms));
        });
      }
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (typed) => {
      const amountOf = (text: string) => this.formats.toMinor(text) ?? 0;
      const terms = {
        region: typed.region || null,
        city: typed.city.trim(),
        cityFee: amountOf(typed.cityFee),
        regionFee: amountOf(typed.regionFee),
        countryFee: typed.countryFee.trim() ? amountOf(typed.countryFee) : null,
      };
      const path = `/sellers/${this.sellerId()}/shipping` as const;
      this.draft.set(this.draftOf(await this.api.send('PATCH', path, terms, shippingTermsSchema)));
      this.saved.set(true);
      this.toasts.show('success', this.texts.translate('common.saved'));
    });
    if (problem) this.problem.set(this.problems.of(problem));
  }

  private draftOf({ region, city, cityFee, regionFee, countryFee }: ShippingTerms): typeof EMPTY {
    return {
      region: region ?? '',
      city,
      cityFee: this.formats.fromMinor(cityFee),
      regionFee: this.formats.fromMinor(regionFee),
      countryFee: countryFee === null ? '' : this.formats.fromMinor(countryFee),
    };
  }
}
