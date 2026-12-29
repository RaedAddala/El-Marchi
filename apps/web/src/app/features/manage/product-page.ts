import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import {
  createdSchema,
  PROBLEM_CODES,
  type Product,
  PRODUCT_TRANSITIONS,
  type ProductAction,
  productSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Api, apiResource, ifStill } from '../../core/api/api';
import { Categories } from '../../core/categories';
import { injectSending, schemaForm } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { Language, languageName } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Notice } from '../../ui/notice';
import { injectActing } from '../../core/act';
import { draftOf, draftSchema, fieldsOf } from './product-draft';
import { ProductImages } from './product-images';
import { type Choice, Picker } from './picker';
import { draftOn, rebase } from './rebase';
import { StateBadge } from '../../core/state-badge';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-product-page',
  imports: [
    Button,
    Control,
    Field,
    FormField,
    FormProblem,
    Notice,
    Picker,
    ProductImages,
    RouterLink,
    StateBadge,
    TranslocoPipe,
  ],
  templateUrl: './product-page.html',
})
export default class ProductPage {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly config = inject(StoreConfigStore);
  protected readonly language = inject(Language);
  private readonly router = inject(Router);
  private readonly texts = inject(TranslocoService);
  protected readonly categories = inject(Categories);
  protected readonly formats = inject(Formats);
  protected readonly session = inject(Session);
  protected readonly acting = injectActing();

  protected readonly isNew = computed(() => this.id() === 'new');
  protected readonly list = computed(() => this.language.home().concat('manage', 'products'));
  protected readonly answer = apiResource(productSchema, () =>
    this.isNew() ? undefined : { path: `/products/${this.id()}` },
  );
  protected readonly product = linkedSignal(() => this.answer.value());
  private readonly draft = draftOn(this.product, (row) => this.draftOf(row));
  protected readonly needsShop = computed(() => this.session.isStaff() && this.isNew());
  protected readonly shop = signal<Choice | undefined>(undefined);
  protected readonly form = schemaForm(this.draft, draftSchema(this.formats), 'product');

  protected readonly sending = injectSending();
  protected readonly clashes = signal<
    readonly { readonly label: string; readonly saved: string }[]
  >([]);
  protected readonly isOvertaken = signal(false);
  protected readonly actions = computed(() =>
    PRODUCT_TRANSITIONS.filter(({ from }) => from === this.product()?.status).map(
      ({ action }) => action,
    ),
  );
  protected readonly languages = computed(() =>
    this.config.value().locales.map((code) => ({ code, name: languageName(code) })),
  );

  protected async save(event: Event): Promise<void> {
    this.isOvertaken.set(false);
    this.clashes.set([]);
    if (this.needsShop() && !this.shop()) {
      event.preventDefault();
      this.sending.problem.set(this.texts.translate('manage.products.noShop'));
      return;
    }
    const known = this.product();
    const problem = await this.sending.send(
      event,
      this.form,
      async (typed) => {
        const fields = fieldsOf(typed, this.formats);
        if (!known) {
          await this.create(fields);
          return;
        }
        const { featured: _featured, ...rest } = fields;
        const change = this.session.isStaff() ? fields : rest;
        const path = `/products/${known.id}` as const;
        const saved = await this.api.send(
          'PATCH',
          path,
          change,
          productSchema,
          ifStill(known.version),
        );
        this.product.set(saved);
        this.draft.set(this.draftOf(saved));
      },
      known ? 'common.saved' : 'manage.products.added',
    );
    if (known && problem?.code === PROBLEM_CODES.preconditionFailed) {
      this.isOvertaken.set(await this.acting.run(() => this.catchUp(known), null));
    }
  }

  protected async act(action: ProductAction): Promise<void> {
    const path = `/products/${this.id()}/${action}` as const;
    await this.acting.run(async () => {
      this.product.set(await this.api.send('POST', path, null, productSchema));
    }, `manage.products.done.${action}`);
  }

  private async create({ slug, ...fields }: ReturnType<typeof fieldsOf>): Promise<void> {
    const { featured: _featured, ...rest } = fields;
    const sellerId = this.shop()?.id;
    const product = { ...rest, ...(slug && { slug }), ...(sellerId && { sellerId }) };
    const { id } = await this.api.send('POST', '/products', product, createdSchema);
    await this.router.navigate(this.list().concat(id), { replaceUrl: true });
  }

  private async catchUp(known: Product): Promise<void> {
    const saved = await this.api.get(`/products/${known.id}`, productSchema);
    const next = this.draftOf(saved);
    const { clashes } = rebase(this.draftOf(known), this.draft(), next);
    this.clashes.set(clashes.map((path) => this.describe(path, next)));
    this.product.set(saved);
  }

  private describe(path: readonly string[], draft: ReturnType<typeof draftOf>) {
    const [field = '', index, part = ''] = path;
    if (field !== 'translations') {
      const { translations: _translations, featured, ...plain } = draft;
      const saved: Partial<Record<string, string>> = {
        ...plain,
        featured: featured ? '✓' : '–',
        categoryId: this.categories.all().find(({ id }) => id === draft.categoryId)?.name ?? '',
        sourceLocale: languageName(draft.sourceLocale),
      };
      return { label: this.texts.translate(`manage.products.${field}`), saved: saved[field] ?? '' };
    }
    const translation = draft.translations[Number(index)];
    const label = this.texts.translate(`manage.products.${part}`);
    return {
      label: `${label} (${languageName(translation?.locale ?? '')})`,
      saved: translation?.[part as 'name' | 'description'] ?? '',
    };
  }

  private draftOf(product: Product | undefined) {
    const { locales } = this.config.value();
    return draftOf(product, locales, this.language.code(), this.formats);
  }
}
