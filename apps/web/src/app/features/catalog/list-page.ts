import { Component, computed, effect, inject, input } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  MAX_AMOUNT,
  MAX_SEARCH_LENGTH,
  pageSchema,
  productSummarySchema,
  sellerSummarySchema,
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
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Pagination } from '../../ui/pagination';
import { StateMessage } from '../../ui/state-message';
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

/** A form that the browser sends itself has its empty fields in the address too. */
const textOrNothing = (text: string | undefined): string | undefined =>
  text === '' ? undefined : text;

@Component({
  selector: 'app-list-page',
  imports: [
    Breadcrumb,
    Button,
    Field,
    Icon,
    NotFoundPage,
    Pagination,
    ProductGrid,
    RouterLink,
    StateMessage,
    TranslocoPipe,
  ],
  templateUrl: './list-page.html',
})
export class ListPage {
  readonly slug = input<string>();
  readonly q = input<string>();
  readonly seller = input(undefined, { transform: textOrNothing });
  readonly inStock = input<string>();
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

  protected readonly words = computed(() => {
    const words = this.q()?.trim().slice(0, MAX_SEARCH_LENGTH);
    return words === '' ? undefined : words;
  });
  protected readonly number = computed(() => {
    const page = Number(this.page() ?? 1);
    return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1;
  });
  protected readonly isInStock = computed(() => this.inStock() === 'true');
  private readonly standardOrder = computed((): Sort => (this.words() ? 'relevance' : 'newest'));
  protected readonly order = computed((): Sort => {
    const wanted = this.sort();
    return wanted !== undefined && Object.hasOwn(SORTS, wanted)
      ? (wanted as Sort)
      : this.standardOrder();
  });
  /** Whoever types 500 to 100 means the prices between them. */
  private readonly prices = computed(() => {
    const [from, to] = [this.amount(this.from()), this.amount(this.to())];
    return from !== undefined && to !== undefined && from > to ? [to, from] : [from, to];
  });

  protected readonly list = apiResource(
    pageSchema(productSummarySchema),
    () => ({
      path: '/products',
      query: {
        ...SORTS[this.order()],
        page: this.number(),
        pageSize: PAGE_SIZE,
        q: this.words(),
        category: this.slug(),
        seller: this.seller(),
        inStock: this.isInStock() || undefined,
        minPrice: this.prices()[0],
        maxPrice: this.prices()[1],
      },
    }),
    {
      // Other goods never stand under a new title.
      sameWhile: () => [this.slug(), this.words(), this.seller()].join('|'),
      isRemembered: true,
    },
  );
  protected readonly shops = apiResource(
    pageSchema(sellerSummarySchema),
    () => ({ path: '/sellers', query: { pageSize: 100 } }),
    { sameWhile: () => true, isRemembered: true },
  );
  protected readonly isBeyond = computed(() => {
    const found = this.list.value();
    return found?.items.length === 0 && found.total > 0;
  });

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
    const shop = this.shops.value()?.items.find(({ slug }) => slug === this.seller());
    return shop ? this.texts.translate('list.from', { seller: shop.name }) : everything;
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
  protected readonly isFiltered = computed(() =>
    [this.from(), this.to(), this.seller(), this.isInStock()].some(Boolean),
  );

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
        isPublic: !this.words() && !this.isFiltered() && !this.isBeyond(),
        ...(page > 1 && { query: { page } }),
      });
    });
  }

  /** Of this list, for a browser that sends the form itself. */
  protected readonly path = computed(() => {
    const slug = this.slug();
    const rest = slug === undefined ? ['products'] : ['categories', slug];
    return `/${[this.language.code(), ...rest].join('/')}`;
  });

  protected linkTo(slug: string): string[] {
    return this.language.home().concat('categories', slug);
  }

  protected async filter(event: Event, form: HTMLFormElement): Promise<void> {
    event.preventDefault();
    const typed = new FormData(form);
    const valueOf = (name: string): string | null => {
      const value = typed.get(name);
      return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
    };
    const sort = valueOf('sort');
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        from: valueOf('from'),
        to: valueOf('to'),
        seller: valueOf('seller'),
        inStock: valueOf('inStock'),
        sort: sort === this.standardOrder() ? null : sort,
        page: null,
      },
      queryParamsHandling: 'merge',
    });
  }

  private amount(typed: string | undefined): number | undefined {
    if (!typed) return undefined;
    const amount = Math.round(Number(typed.replace(',', '.')) * this.formats.minorUnits());
    return amount >= 0 && amount <= MAX_AMOUNT ? amount : undefined;
  }
}
