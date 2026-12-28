import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { type Seller, sellerSchema, slugSchema, type User, userSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { sendForm } from '../../core/forms';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';
import { injectActing } from './act';
import { DeliveryForm } from './delivery-form';
import { PersonPicker } from './person-picker';
import { StateBadge } from './state-badge';

const typedSchema = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100)),
  slug: z.union([z.literal(''), slugSchema]),
});

/** A new shop, or one that is there. */
@Component({
  selector: 'app-shop-page',
  imports: [
    Button,
    Control,
    DeliveryForm,
    Field,
    FormField,
    Link,
    Notice,
    PersonPicker,
    RouterLink,
    Skeleton,
    StateBadge,
    TranslocoPipe,
  ],
  template: `
    <p class="pb-2">
      <a appLink [routerLink]="list()">{{ 'manage.pages.shops' | transloco }}</a>
    </p>
    @if (loadProblem(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (!isNew() && !shop()) {
      <app-skeleton class="h-96" />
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
          <app-state-badge of="accountStates" [value]="known.status" />
        }
      </div>
      <div class="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <form method="post" novalidate (submit)="save($event)" class="flex max-w-md flex-col gap-5">
          @if (problem(); as text) {
            <app-notice kind="danger">{{ text }}</app-notice>
          }
          <app-field [label]="'manage.shops.name' | transloco">
            <input autocomplete="off" dir="auto" [formField]="form.name" />
          </app-field>
          <app-field
            [label]="'manage.slug' | transloco"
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
              <app-person-picker [(chosen)]="chosen" />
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
export class ShopPage {
  /** `new` for one that is not there yet. */
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  private readonly router = inject(Router);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly acting = injectActing();

  protected readonly isNew = computed(() => this.id() === 'new');
  protected readonly list = computed(() => this.language.home().concat('manage', 'shops'));
  private readonly answer = apiResource(sellerSchema, () =>
    this.isNew() ? undefined : { path: `/sellers/${this.id()}` },
  );
  protected readonly shop = signal<Seller | undefined>(undefined);
  protected readonly owner = apiResource(userSchema, () => {
    const shop = this.shop();
    return shop && { path: `/users/${shop.ownerId}` };
  });
  protected readonly chosen = signal<User | undefined>(undefined);
  protected readonly isHandingOver = signal(false);
  protected readonly problem = signal('');
  protected readonly loadProblem = computed(() => {
    const error = this.answer.error();
    return error ? this.problems.of(problemOf(error)) : '';
  });
  private readonly draft = signal({ name: '', slug: '' });
  protected readonly form = form(
    this.draft,
    (path) => {
      validateStandardSchema(path, typedSchema);
    },
    { name: 'shop' },
  );

  constructor() {
    effect(() => {
      const shop = this.answer.value();
      if (shop) {
        untracked(() => {
          this.receive(shop);
        });
      }
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const ownerId = this.chosen()?.id;
    const known = this.shop();
    if (!known && ownerId === undefined) {
      this.problem.set(this.texts.translate('manage.shops.noOwner'));
      return;
    }
    const problem = await sendForm(this.form, async ({ name, slug }) => {
      const fields = { name, ...(slug && { slug }), ...(ownerId !== undefined && { ownerId }) };
      if (known) {
        const path = `/sellers/${known.id}` as const;
        this.receive(await this.api.send('PATCH', path, fields, sellerSchema));
        this.toasts.show('success', this.texts.translate('common.saved'));
        return;
      }
      const { id } = await this.api.send('POST', '/sellers', fields, sellerSchema);
      this.toasts.show('success', this.texts.translate('manage.shops.added'));
      await this.router.navigate(this.list().concat(id), { replaceUrl: true });
    });
    if (problem) this.problem.set(this.problems.of(problem));
  }

  protected async act({ id, status }: Seller): Promise<void> {
    const path = `/sellers/${id}/${status === 'active' ? 'suspend' : 'reopen'}` as const;
    await this.acting.run(async () => {
      this.shop.set(await this.api.send('POST', path, null, sellerSchema));
    });
  }

  private receive(shop: Seller): void {
    this.shop.set(shop);
    this.draft.set({ name: shop.name, slug: shop.slug });
    this.chosen.set(undefined);
    this.isHandingOver.set(false);
  }
}
