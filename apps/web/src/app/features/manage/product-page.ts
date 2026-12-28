import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import {
  applyWhen,
  form,
  FormField,
  required,
  validateStandardSchema,
} from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import {
  pageSchema,
  PROBLEM_CODES,
  type Product,
  PRODUCT_TRANSITIONS,
  type ProductAction,
  productSchema,
  sellerSchema,
} from '@el-marchi/contracts';
import { findLocale } from '@el-marchi/i18n';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Api, apiResource, ifStill } from '../../core/api/api';
import { type ApiProblem, problemOf } from '../../core/api/problem';
import { Categories } from '../../core/categories';
import { sendForm } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';
import { injectActing } from './act';
import { changesOf, draftOf, draftSchema, fieldsOf } from './product-draft';
import { ProductImages } from './product-images';
import { rebase } from './rebase';
import { StateBadge } from './state-badge';

/** A new product, or one that is there. */
@Component({
  selector: 'app-product-page',
  imports: [
    Button,
    Control,
    Field,
    FormField,
    Link,
    Notice,
    ProductImages,
    RouterLink,
    Skeleton,
    StateBadge,
    TranslocoPipe,
  ],
  templateUrl: './product-page.html',
})
export class ProductPage {
  /** `new` for one that is not there yet. */
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly config = inject(StoreConfigStore);
  protected readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  private readonly router = inject(Router);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly categories = inject(Categories);
  protected readonly formats = inject(Formats);
  protected readonly session = inject(Session);
  protected readonly acting = injectActing();

  protected readonly isNew = computed(() => this.id() === 'new');
  protected readonly list = computed(() => this.language.home().concat('manage', 'products'));
  protected readonly shops = apiResource(pageSchema(sellerSchema), () =>
    this.session.isStaff() && this.isNew()
      ? { path: '/sellers/managed', query: { status: 'active', pageSize: 100 } }
      : undefined,
  );
  private readonly answer = apiResource(productSchema, () =>
    this.isNew() ? undefined : { path: `/products/${this.id()}` },
  );
  /** As it was last read or saved; what is typed is compared with it. */
  protected readonly product = signal<Product | undefined>(undefined);
  private readonly draft = signal(this.draftOf(undefined));
  protected readonly form = form(
    this.draft,
    (path) => {
      validateStandardSchema(path, draftSchema(this.formats));
      applyWhen(
        path,
        () => this.session.isStaff() && this.isNew(),
        (staff) => {
          required(staff.sellerId);
        },
      );
    },
    { name: 'product' },
  );

  protected readonly problem = signal('');
  protected readonly loadProblem = computed(() => {
    const error = this.answer.error();
    return error ? this.problems.of(problemOf(error)) : '';
  });
  /** What somebody else has changed as well. */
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
    this.config.value().locales.map((code) => ({ code, name: findLocale(code)?.name ?? code })),
  );

  constructor() {
    effect(() => {
      const product = this.answer.value();
      if (product) {
        untracked(() => {
          this.receive(product);
        });
      }
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    this.isOvertaken.set(false);
    this.clashes.set([]);
    const problem = await sendForm(this.form, async (typed) => {
      const fields = fieldsOf(typed, this.formats);
      const known = this.product();
      if (!known) {
        await this.create(fields, typed.sellerId);
        return;
      }
      const changes = changesOf(fieldsOf(this.draftOf(known), this.formats), fields);
      const saved = await this.api
        .send('PATCH', `/products/${known.id}`, changes, productSchema, ifStill(known.version))
        .catch(async (error: unknown) => {
          const refusal = problemOf(error);
          if (refusal.code === PROBLEM_CODES.preconditionFailed) await this.catchUp(known.id);
          throw refusal;
        });
      this.product.set(saved);
      this.draft.set(this.draftOf(saved));
      this.toasts.show('success', this.texts.translate('common.saved'));
    });
    this.tell(problem);
  }

  protected async act(action: ProductAction): Promise<void> {
    const path = `/products/${this.id()}/${action}` as const;
    await this.acting.run(async () => {
      this.receive(await this.api.send('POST', path, null, productSchema));
    }, `manage.products.done.${action}`);
  }

  protected async refresh(): Promise<void> {
    this.receive(await this.api.get(`/products/${this.id()}`, productSchema));
  }

  private async create(
    { slug, ...fields }: ReturnType<typeof fieldsOf>,
    sellerId: string,
  ): Promise<void> {
    const { featured: _featured, ...rest } = fields;
    const product = { ...rest, ...(slug && { slug }), ...(sellerId && { sellerId }) };
    const { id } = await this.api.send('POST', '/products', product, productSchema);
    this.toasts.show('success', this.texts.translate('manage.products.added'));
    await this.router.navigate(this.list().concat(id), { replaceUrl: true });
  }

  private tell(problem: ApiProblem | undefined): void {
    if (!problem) return;
    if (problem.code === PROBLEM_CODES.preconditionFailed) this.isOvertaken.set(true);
    else this.problem.set(this.problems.of(problem));
  }

  /** Reads what somebody else has saved, and keeps what is typed here. */
  private async catchUp(id: string): Promise<void> {
    const paths = this.receive(await this.api.get(`/products/${id}`, productSchema));
    const saved = this.product();
    if (saved) {
      const draft = this.draftOf(saved);
      this.clashes.set(paths.map((path) => this.describe(path, draft)));
    }
  }

  private receive(product: Product): readonly (readonly string[])[] {
    const known = this.product();
    const next = this.draftOf(product);
    const { draft, clashes } = known
      ? rebase(this.draftOf(known), this.draft(), next)
      : { draft: next, clashes: [] };
    this.product.set(product);
    this.draft.set(draft);
    return clashes;
  }

  private describe(path: readonly string[], draft: ReturnType<typeof draftOf>) {
    const [field = '', index, part = ''] = path;
    if (field !== 'translations') {
      const { translations: _translations, featured, ...plain } = draft;
      const saved: Partial<Record<string, string>> = {
        ...plain,
        featured: featured ? '✓' : '–',
        categoryId: this.categories.all().find(({ id }) => id === draft.categoryId)?.name ?? '',
        sourceLocale: findLocale(draft.sourceLocale)?.name ?? '',
      };
      return { label: this.texts.translate(`manage.products.${field}`), saved: saved[field] ?? '' };
    }
    const translation = draft.translations[Number(index)];
    const label = this.texts.translate(`manage.products.${part}`);
    return {
      label: `${label} (${findLocale(translation?.locale ?? '')?.name ?? ''})`,
      saved: translation?.[part as 'name' | 'description'] ?? '',
    };
  }

  private draftOf(product: Product | undefined) {
    const { locales } = this.config.value();
    return draftOf(product, locales, this.language.code(), this.formats);
  }
}
