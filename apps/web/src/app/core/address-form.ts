import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { form, FormField, required, validateStandardSchema } from '@angular/forms/signals';
import { type Address, addressSchema, createAddressSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Button } from '../ui/button';
import { Control, Field } from '../ui/field';
import { newId } from '../ui/new-id';
import { Notice } from '../ui/notice';
import { Api } from './api/api';
import { sendForm } from './forms';
import { ProblemTexts } from './i18n/problem-texts';
import { barePhone, typedPhoneSchema } from './phone';
import { Places } from './places';
import { Session } from './session';

const { name, line1, city } = createAddressSchema.shape;
const typedSchema = z.object({
  name,
  phone: typedPhoneSchema,
  line1,
  line2: z.string().check(z.maxLength(200)),
  region: z.string(),
  city,
  postalCode: z.string().check(z.maxLength(20)),
});

/** A new address, or a change to `address`. */
@Component({
  selector: 'app-address-form',
  imports: [Button, Control, Field, FormField, Notice, TranslocoPipe],
  template: `
    <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
      @if (problem(); as text) {
        <app-notice kind="danger">{{ text }}</app-notice>
      }
      <app-field [label]="'address.name' | transloco">
        <input autocomplete="name" [formField]="form.name" />
      </app-field>
      <app-field [label]="'fields.phone' | transloco" [hint]="'address.phoneHint' | transloco">
        <input type="tel" autocomplete="tel" dir="ltr" [formField]="form.phone" />
      </app-field>
      <app-field [label]="'address.line1' | transloco">
        <input autocomplete="address-line1" [formField]="form.line1" />
      </app-field>
      <app-field [label]="'address.line2' | transloco" [hint]="'address.optional' | transloco">
        <input autocomplete="address-line2" [formField]="form.line2" />
      </app-field>
      @if (places.regions().length > 0) {
        <app-field [label]="'address.region' | transloco">
          <select autocomplete="address-level1" [formField]="form.region">
            <option value="">{{ 'address.choose' | transloco }}</option>
            @for (region of places.regions(); track region.code) {
              <option [value]="region.code">{{ region.name }}</option>
            }
          </select>
        </app-field>
      }
      <div class="grid gap-5 sm:grid-cols-[2fr_1fr]">
        <app-field [label]="'address.city' | transloco">
          <input autocomplete="address-level2" [attr.list]="citiesId" [formField]="form.city" />
        </app-field>
        <datalist [id]="citiesId">
          @for (name of cities(); track name) {
            <option [value]="name"></option>
          }
        </datalist>
        <app-field [label]="'address.postalCode' | transloco">
          <input autocomplete="postal-code" dir="ltr" [formField]="form.postalCode" />
        </app-field>
      </div>
      <div class="flex flex-wrap gap-3">
        <button appButton type="submit" [busy]="form().submitting()">
          {{ 'address.save' | transloco }}
        </button>
        <ng-content />
      </div>
    </form>
  `,
})
export class AddressForm {
  readonly address = input<Address>();
  readonly saved = output<Address>();

  protected readonly places = inject(Places);
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly problems = inject(ProblemTexts);

  protected readonly citiesId = newId();
  protected readonly problem = signal('');
  protected readonly cities = computed(() => this.places.citiesOf(this.form.region().value()));
  private readonly value = linkedSignal(() => {
    const [known, account] = [this.address(), this.session.account()];
    return {
      name: known?.name ?? account?.name ?? '',
      phone: known?.phone ?? account?.phone ?? '',
      line1: known?.line1 ?? '',
      line2: known?.line2 ?? '',
      region: known?.region ?? '',
      city: known?.city ?? '',
      postalCode: known?.postalCode ?? '',
    };
  });
  protected readonly form = form(
    this.value,
    (path) => {
      validateStandardSchema(path, typedSchema);
      required(path.region, { when: () => this.places.regions().length > 0 });
    },
    { name: 'address' },
  );

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const known = this.address();
    const problem = await sendForm(this.form, async (value) => {
      const address = {
        ...value,
        phone: barePhone(value.phone),
        line2: value.line2.trim() || null,
        region: value.region || null,
        postalCode: value.postalCode.trim() || null,
      };
      this.saved.emit(
        known
          ? await this.api.send('PATCH', `/me/addresses/${known.id}`, address, addressSchema)
          : await this.api.send('POST', '/me/addresses', address, addressSchema),
      );
    });
    if (problem) this.problem.set(this.problems.of(problem));
  }
}
