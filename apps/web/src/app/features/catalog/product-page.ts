import { Component, computed, effect, inject, input, type Signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { productDetailSchema, relatedProductsSchema } from '@el-marchi/contracts';
import { translateSignal, TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { CartStore } from '../../core/cart';
import { Head } from '../../core/head';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { NotFoundPage } from '../../core/not-found-page';
import { Breadcrumb, type Crumb } from '../../ui/breadcrumb';
import { Button } from '../../ui/button';
import { Gallery } from '../../ui/gallery';
import { Icon } from '../../ui/icon';
import { Link } from '../../ui/link';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { StateMessage } from '../../ui/state-message';
import { ProductGrid } from './product-grid';

const DESCRIPTION_LENGTH = 160;

@Component({
  selector: 'app-product-page',
  imports: [
    Breadcrumb,
    Button,
    Gallery,
    Icon,
    Link,
    NotFoundPage,
    Price,
    ProductGrid,
    RouterLink,
    Skeleton,
    StateMessage,
    TranslocoPipe,
  ],
  templateUrl: './product-page.html',
})
export class ProductPage {
  readonly slug = input.required<string>();

  private readonly texts = inject(TranslocoService);
  protected readonly cart = inject(CartStore);
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);

  protected readonly product = apiResource(
    productDetailSchema,
    () => ({
      path: `/products/by-slug/${encodeURIComponent(this.slug())}`,
    }),
    { sameWhile: () => this.slug(), isRemembered: true },
  );
  protected readonly related = apiResource(
    relatedProductsSchema,
    () => {
      const id = this.product.value()?.id;
      return id === undefined ? undefined : { path: `/products/${id}/related` };
    },
    { sameWhile: () => this.slug(), isRemembered: true },
  );
  protected readonly isMissing = computed(() => {
    const error = this.product.error();
    return error !== undefined && problemOf(error).isNotFound;
  });

  private readonly homeText = translateSignal('common.home');
  protected readonly crumbs = computed((): Crumb[] => {
    const product = this.product.value();
    if (!product) return [];
    return [
      { text: this.homeText(), link: this.language.home() },
      ...product.categories.map(({ slug, name }) => ({
        text: name,
        link: [...this.language.home(), 'categories', slug],
      })),
      { text: product.name },
    ];
  });
  protected readonly pictureLabel = this.numbered('product.picture');
  protected readonly enlargeLabel = this.numbered('product.enlarge');

  constructor() {
    const head = inject(Head);
    const router = inject(Router);
    const address = (link: readonly string[]): string =>
      head.absolute(router.createUrlTree([...link]).toString());
    effect(() => {
      if (this.product.error() && !this.isMissing()) head.setStatus(503);
    });
    effect(() => {
      const product = this.product.value();
      if (!product) return;
      const { name, brand, price, seller, inStock } = product;
      const pageOf = [...this.language.home(), 'products', product.slug];
      const images = product.images.flatMap(({ variants }) => variants.at(-1)?.url ?? []);
      head.set({
        title: name,
        description: product.description.slice(0, DESCRIPTION_LENGTH),
        image: images[0],
        data: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: this.crumbs().map(({ text, link }, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: text,
              item: address(link ?? pageOf),
            })),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name,
            sku: product.id,
            url: address(pageOf),
            description: product.description,
            image: images.map((url) => head.absolute(url)),
            ...(brand !== null && { brand: { '@type': 'Brand', name: brand } }),
            offers: {
              '@type': 'Offer',
              price: price.amount / this.formats.minorUnits(),
              priceCurrency: price.currency,
              availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`,
              seller: { '@type': 'Organization', name: seller.name },
            },
          },
        ],
      });
    });
  }

  private numbered(key: string): Signal<(number: number) => string> {
    return computed(() => {
      this.homeText();
      return (number) => this.texts.translate(key, { number: this.formats.number(number) });
    });
  }
}
