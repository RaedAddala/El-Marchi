import { Component, computed, inject, signal } from '@angular/core';
import { pageSchema, productSummarySchema } from '@el-marchi/contracts';
import { apiResource } from '../../core/api/api';
import { Badge } from '../../ui/badge';
import { Breadcrumb } from '../../ui/breadcrumb';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Gallery } from '../../ui/gallery';
import { Icon } from '../../ui/icon';
import { Link } from '../../ui/link';
import { Menu } from '../../ui/menu';
import { Notice } from '../../ui/notice';
import { Pagination, type PaginationText } from '../../ui/pagination';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { StateMessage } from '../../ui/state-message';
import { Switch } from '../../ui/switch';
import { Toasts } from '../../ui/toast';

/** In development only, at `/en/gallery`. */
@Component({
  selector: 'app-gallery-page',
  imports: [
    Badge,
    Breadcrumb,
    Button,
    Dialog,
    Field,
    Gallery,
    Icon,
    Link,
    Menu,
    Notice,
    Pagination,
    Price,
    Skeleton,
    StateMessage,
    Switch,
  ],
  templateUrl: './gallery-page.html',
})
export class GalleryPage {
  protected readonly toasts = inject(Toasts);
  protected readonly isDialogOpen = signal(false);
  protected readonly settings = [
    { theme: 'light', dir: 'ltr', lang: 'en', words: 'Brass lantern' },
    { theme: 'dark', dir: 'ltr', lang: 'en', words: 'Brass lantern' },
    { theme: 'light', dir: 'rtl', lang: 'ar', words: 'فانوس نحاسي' },
    { theme: 'dark', dir: 'rtl', lang: 'ar', words: 'فانوس نحاسي' },
  ] as const;
  protected readonly crumbs = [{ text: 'A', link: ['.'] }, { text: 'B' }];
  protected readonly price = { amount: 118_000, currency: 'TND' };
  protected readonly pagesOf = (index: number): PaginationText => ({
    label: `Pages ${index}`,
    previous: 'Previous',
    next: 'Next',
    page: (page) => `Page ${page}`,
  });
  private readonly products = apiResource(pageSchema(productSummarySchema), () => ({
    path: '/products',
    query: { pageSize: 3 },
  }));
  protected readonly pictures = computed(() =>
    (this.products.value()?.items ?? []).flatMap(({ image }) => image ?? []),
  );
  protected readonly pictureLabel = (number: number): string => `Picture ${number}`;
  protected readonly enlargeLabel = (number: number): string => `Enlarge picture ${number}`;
}
