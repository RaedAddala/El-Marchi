import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  MAX_AMOUNT,
  MAX_SEARCH_LENGTH,
  pageSchema,
  productSummarySchema,
} from '@el-marchi/contracts';
import { translateSignal, TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Categories } from '../../core/categories';
import { Head } from '../../core/head';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { NotFoundPage } from '../../core/not-found-page';
import { StoreConfigStore } from '../../core/store-config';
import { Breadcrumb, type Crumb } from '../../ui/breadcrumb';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Pagination } from '../../ui/pagination';
import { SelectField } from '../../ui/select-field';
import { StateMessage } from '../../ui/state-message';
import { TextField } from '../../ui/text-field';
import { ProductGrid } from './product-grid';

const PAGE_SIZE = 24;

const SORTS = {
  relevance: { sort: 'relevance', order: 'desc' },
  newest: { sort: 'created_at', order: 'desc' },
  priceAsc: { sort: 'price', order: 'asc' },
  priceDesc: { sort: 'price', order: 'desc' },
  name: { sort: 'name', order: 'asc' },
} as const;

type Sort = keyof typeof SORTS;

@Component({
  selector: 'app-list-page',
  imports: [
    Breadcrumb,
    Button,
    Icon,
    NotFoundPage,
    Pagination,
    ProductGrid,
    RouterLink,
    SelectField,
    StateMessage,
    TextField,
    TranslocoPipe,
  ],
  templateUrl: './list-page.html',
})
export class ListPage {
  readonly slug = input<string>();
  readonly q = input<string>();
  readonly seller = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly texts = inject(TranslocoService);
  private readonly language = inject(Language);
  protected readonly categories = inject(Categories);
  protected readonly formats = inject(Formats);
  protected readonly areFiltersOpen = signal(false);

  private readonly words = computed(() => {
    const words = this.q()?.trim().slice(0, MAX_SEARCH_LENGTH);
    return words === '' ? undefined : words;
  });
  protected readonly number = computed(() => {
    const page = Number(this.page() ?? 1);
    return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1;
  });
  protected readonly order = computed((): Sort => {
    const wanted = this.sort();
    const standard: Sort = this.words() ? 'relevance' : 'newest';
    return wanted !== undefined && Object.hasOwn(SORTS, wanted) ? (wanted as Sort) : standard;
  });

  protected readonly list = apiResource(pageSchema(productSummarySchema), () => ({
    path: '/products',
    query: {
      ...SORTS[this.order()],
      page: this.number(),
      pageSize: PAGE_SIZE,
      q: this.words(),
      category: this.slug(),
      seller: this.seller(),
      minPrice: this.amount(this.from()),
      maxPrice: this.amount(this.to()),
    },
  }));

  protected readonly category = computed(() => {
    const slug = this.slug();
    return slug === undefined ? undefined : this.categories.bySlug(slug);
  });
  protected readonly department = computed(() => {
    const parentId = this.category()?.parentId;
    return parentId ? this.categories.all().find(({ id }) => id === parentId) : this.category();
  });
  protected readonly isUnknown = computed(
    () => this.slug() !== undefined && this.categories.all().length > 0 && !this.category(),
  );
  protected readonly choices = computed(() => {
    const department = this.department();
    return department ? this.categories.within(department) : this.categories.departments();
  });

  private readonly everything = translateSignal('list.everything');
  protected readonly heading = computed(() => {
    // Also read for its own sake: everything below is said again in another language.
    const everything = this.everything();
    const category = this.category();
    if (category) return category.name;
    const q = this.words();
    if (q !== undefined) return this.texts.translate('list.resultsFor', { q });
    const [first] = this.list.hasValue() ? this.list.value().items : [];
    return this.seller() !== undefined && first
      ? this.texts.translate('list.from', { seller: first.seller.name })
      : everything;
  });
  protected readonly crumbs = computed((): Crumb[] => {
    const home = this.language.home();
    this.everything();
    const department = this.department();
    const isInside = department && department !== this.category();
    return [
      { text: this.texts.translate('common.home'), link: home },
      ...(isInside
        ? [{ text: department.name, link: [...home, 'categories', department.slug] }]
        : []),
      { text: this.heading() },
    ];
  });

  protected readonly sorts = computed(() => {
    this.everything();
    const names = Object.keys(SORTS) as Sort[];
    return names
      .filter((name) => name !== 'relevance' || this.words() !== undefined)
      .map((value) => ({ value, text: this.texts.translate(`list.sorts.${value}`) }));
  });
  protected readonly isFiltered = computed(() => Boolean(this.from() ?? this.to()));

  constructor() {
    const head = inject(Head);
    const config = inject(StoreConfigStore);
    effect(() => {
      if (this.list.error()) head.setStatus(503);
    });
    effect(() => {
      const name = this.heading();
      const page = this.number();
      const { name: store } = config.value();
      head.set({
        title: name,
        description: this.texts.translate('list.description', { name, store }),
        image: this.category()?.image?.variants.at(-1)?.url,
        // Endless combinations of words and prices are no pages of their own.
        isPublic: !this.words() && !this.isFiltered() && this.seller() === undefined,
        ...(page > 1 && { query: { page } }),
      });
    });
  }

  protected linkTo(slug: string): string[] {
    return this.language.home().concat('categories', slug);
  }

  protected async filter(change: Record<string, string | null>): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...change, page: null },
      queryParamsHandling: 'merge',
    });
  }

  protected async filterByPrice(event: Event, from: string, to: string): Promise<void> {
    event.preventDefault();
    this.areFiltersOpen.set(false);
    await this.filter({ from: from.trim() || null, to: to.trim() || null });
  }

  private amount(typed: string | undefined): number | undefined {
    if (!typed) return undefined;
    const amount = Math.round(Number(typed.replace(',', '.')) * this.formats.minorUnits());
    return amount >= 0 && amount <= MAX_AMOUNT ? amount : undefined;
  }
}
