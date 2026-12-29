import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import {
  createdSchema,
  type Seller,
  sellerSchema,
  slugSchema,
  userSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Notice } from '../../ui/notice';
import { injectActing } from '../../core/act';
import { DeliveryForm } from './delivery-form';
import { type Choice, Picker } from './picker';
import { StateBadge } from '../../core/state-badge';
import { FormProblem } from '../../ui/form-problem';

const typedSchema = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100)),
  slug: z.union([z.literal(''), slugSchema]),
});

@Component({
  selector: 'app-shop-page',
  imports: [
    Button,
    Control,
    DeliveryForm,
    Field,
    FormField,
    FormProblem,
    Notice,
    Picker,
    RouterLink,
    StateBadge,
    TranslocoPipe,
  ],
  template: `
    <p class="pb-2">
      <a class="link" [routerLink]="list()">{{ 'manage.pages.shops' | transloco }}</a>
    </p>
    @if (answer.problemText(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (!isNew() && !shop()) {
      <div class="skeleton h-96"></div>
    } @else {
      <div class="flex flex-wrap items-center gap-4 pb-6">
        <h1 class="text-section">
          @if (shop(); as known) {
            <bdi>{{ known.name }}</bdi>
          } @else {
            {{ 'manage.shops.add' | transloco }}
          }
        </h1>
        @if (shop(); as known) {
          <app-state-badge texts="manage.accountStates" [value]="known.status" />
        }
      </div>
      <div class="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
          <app-form-problem [text]="sending.problem()" />
          <app-field [label]="'fields.name' | transloco">
            <input autocomplete="off" dir="auto" [formField]="form.name" />
          </app-field>
          <app-field
            [label]="'manage.products.slug' | transloco"
            [hint]="(isNew() ? 'manage.slugHintNew' : 'manage.slugHint') | transloco"
          >
            <input dir="ltr" autocomplete="off" [formField]="form.slug" />
          </app-field>
          <fieldset>
            <legend class="pb-2 text-lg font-semibold">
              {{ 'manage.shops.owner' | transloco }}
            </legend>
            @if (owner.value(); as person) {
              <p class="pb-3">
                <bdi class="font-medium">{{ person.name }}</bdi> ·
                <bdi class="text-quiet">{{ person.email }}</bdi>
              </p>
            }
            @if (isNew() || isHandingOver()) {
              <app-picker
                path="/users"
                [label]="'manage.people.find' | transloco"
                [(chosen)]="chosen"
              />
              <p class="pt-2 text-sm text-quiet">{{ 'manage.shops.ownerHint' | transloco }}</p>
            } @else {
              <button appButton="quiet" type="button" (click)="isHandingOver.set(true)">
                {{ 'manage.shops.handOver' | transloco }}
              </button>
            }
          </fieldset>
          <div class="flex flex-wrap gap-3">
            <button appButton type="submit" [busy]="form().submitting()">
              {{ (isNew() ? 'manage.shops.create' : 'common.save') | transloco }}
            </button>
            @if (shop(); as known) {
              <button
                [appButton]="known.status === 'active' ? 'danger' : 'secondary'"
                type="button"
                [busy]="acting.isBusy()"
                (click)="act(known)"
              >
                {{
                  'manage.shops.do.' + (known.status === 'active' ? 'suspend' : 'reopen')
                    | transloco
                }}
              </button>
            }
          </div>
        </form>
        @if (shop(); as known) {
          <section>
            <h2 class="pb-4 text-2xl">{{ 'manage.pages.delivery' | transloco }}</h2>
            <app-delivery-form [sellerId]="known.id" />
          </section>
        }
      </div>
    }
  `,
})
export default class ShopPage {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  private readonly router = inject(Router);
  private readonly texts = inject(TranslocoService);
  protected readonly acting = injectActing();

  protected readonly isNew = computed(() => this.id() === 'new');
  protected readonly list = computed(() => this.language.home().concat('manage', 'shops'));
  protected readonly answer = apiResource(sellerSchema, () =>
    this.isNew() ? undefined : { path: `/sellers/${this.id()}` },
  );
  protected readonly shop = linkedSignal(() => this.answer.value());
  protected readonly owner = apiResource(userSchema, () => {
    const shop = this.shop();
    return shop && { path: `/users/${shop.ownerId}` };
  });
  protected readonly chosen = signal<Choice | undefined>(undefined);
  protected readonly isHandingOver = signal(false);
  protected readonly sending = injectSending();
  private readonly saved = computed(
    () => ({ name: this.shop()?.name ?? '', slug: this.shop()?.slug ?? '' }),
    { equal: (one, other) => one.name === other.name && one.slug === other.slug },
  );
  private readonly draft = linkedSignal(() => this.saved());
  protected readonly form = schemaForm(this.draft, typedSchema, 'shop');

  protected async save(event: Event): Promise<void> {
    const ownerId = this.chosen()?.id;
    const known = this.shop();
    if (!known && ownerId === undefined) {
      event.preventDefault();
      this.sending.problem.set(this.texts.translate('manage.shops.noOwner'));
      return;
    }
    await this.sending.send(
      event,
      this.form,
      async ({ name, slug }) => {
        const fields = { name, ...(slug && { slug }), ...(ownerId !== undefined && { ownerId }) };
        if (known) {
          const path = `/sellers/${known.id}` as const;
          this.shop.set(await this.api.send('PATCH', path, fields, sellerSchema));
          this.chosen.set(undefined);
          this.isHandingOver.set(false);
          return;
        }
        const { id } = await this.api.send('POST', '/sellers', fields, createdSchema);
        this.chosen.set(undefined);
        await this.router.navigate(this.list().concat(id), { replaceUrl: true });
      },
      known ? 'common.saved' : 'manage.shops.added',
    );
  }

  protected async act({ id, status }: Seller): Promise<void> {
    const path = `/sellers/${id}/${status === 'active' ? 'suspend' : 'reopen'}` as const;
    await this.acting.run(async () => {
      this.shop.set(await this.api.send('POST', path, null, sellerSchema));
    });
  }
}
