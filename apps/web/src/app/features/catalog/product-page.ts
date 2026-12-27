import { Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { productDetailSchema, relatedProductsSchema } from '@el-marchi/contracts';
import { translateSignal, TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Head } from '../../core/head';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { NotFoundPage } from '../../core/not-found-page';
import { Breadcrumb, type Crumb } from '../../ui/breadcrumb';
import { Button } from '../../ui/button';
import { Gallery } from '../../ui/gallery';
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
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);

  protected readonly product = apiResource(productDetailSchema, () => ({
    path: `/products/by-slug/${encodeURIComponent(this.slug())}`,
  }));
  protected readonly related = apiResource(relatedProductsSchema, () => {
    const id = this.product.hasValue() ? this.product.value().id : undefined;
    return id === undefined ? undefined : { path: `/products/${id}/related` };
  });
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
  protected readonly pictureLabel = computed(() => {
    this.homeText();
    return (number: number): string =>
      this.texts.translate('product.picture', { number: this.formats.number(number) });
  });

  constructor() {
    const head = inject(Head);
    effect(() => {
      if (this.product.error() && !this.isMissing()) head.setStatus(503);
    });
    effect(() => {
      const product = this.product.hasValue() ? this.product.value() : undefined;
      if (!product) return;
      const { name, brand, price, seller, inStock } = product;
      const images = product.images.flatMap(({ variants }) => variants.at(-1)?.url ?? []);
      head.set({
        title: name,
        description: product.description.slice(0, DESCRIPTION_LENGTH),
        image: images[0],
        data: {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name,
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
      });
    });
  }
}
