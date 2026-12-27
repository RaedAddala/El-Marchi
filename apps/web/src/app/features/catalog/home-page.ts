import { Component, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, productSummarySchema } from '@el-marchi/contracts';
import { translateSignal, TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Categories } from '../../core/categories';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { StoreConfigStore } from '../../core/store-config';
import { Link } from '../../ui/link';
import { Picture } from '../../ui/picture';
import { ProductGrid } from './product-grid';

const PLATES = [
  'bg-plate-straw',
  'bg-plate-petal',
  'bg-white',
  'bg-plate-mint',
  'bg-plate-sky',
] as const;

const SHOWN = 8;
const LASTING = { sameWhile: () => true, isRemembered: true };

@Component({
  selector: 'app-home-page',
  imports: [Link, Picture, ProductGrid, RouterLink, TranslocoPipe],
  templateUrl: './home-page.html',
})
export class HomePage {
  protected readonly categories = inject(Categories);
  protected readonly language = inject(Language);
  private readonly page = pageSchema(productSummarySchema);
  protected readonly newest = apiResource(
    this.page,
    () => ({
      path: '/products',
      query: { sort: 'created_at', pageSize: SHOWN },
    }),
    LASTING,
  );
  protected readonly featured = apiResource(
    this.page,
    () => ({
      path: '/products',
      query: { featured: true, pageSize: SHOWN },
    }),
    LASTING,
  );

  protected readonly plateOf = (index: number): string => PLATES[index % PLATES.length] ?? '';

  constructor() {
    const head = inject(Head);
    const config = inject(StoreConfigStore);
    const description = translateSignal('home.text');
    effect(() => {
      const { name } = config.value();
      head.set({ title: name, description: description() });
    });
  }
}
