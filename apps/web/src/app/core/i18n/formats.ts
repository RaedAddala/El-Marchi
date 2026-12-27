import { computed, inject, Service } from '@angular/core';
import { translateSignal, TranslocoService } from '@jsverse/transloco';
import type { PaginationText } from '../../ui/pagination';
import { StoreConfigStore } from '../store-config';
import { Language } from './language';

/**
 * Arabic in Tunisia uses other digits than Arabic in Egypt, so the country is part of the tag.
 */
@Service()
export class Formats {
  private readonly language = inject(Language);
  private readonly config = inject(StoreConfigStore);
  private readonly texts = inject(TranslocoService);
  private readonly pagesLabel = translateSignal('pages.label');

  readonly tag = computed(() => `${this.language.code()}-${this.config.value().country}`);

  readonly pagination = computed((): PaginationText => {
    // Read so that the words follow the language.
    const label = this.pagesLabel();
    return {
      label,
      previous: this.texts.translate('pages.previous'),
      next: this.texts.translate('pages.next'),
      page: (page) => this.texts.translate('pages.page', { page: this.number(page) }),
    };
  });

  number(value: number): string {
    return new Intl.NumberFormat(this.tag()).format(value);
  }

  dateTime(iso: string): string {
    const format = new Intl.DateTimeFormat(this.tag(), {
      dateStyle: 'medium',
      timeStyle: 'short',
      // CLDR has "5:00 PM" for French in Tunisia, where people write 17:00.
      hourCycle: 'h23',
      // The server is elsewhere, and what it writes must not change in the browser.
      timeZone: this.config.value().timeZone,
    });
    return format.format(new Date(iso));
  }

  currency(): string {
    const { currency } = this.config.value();
    const format = new Intl.NumberFormat(this.tag(), { style: 'currency', currency });
    return format.formatToParts(0).find(({ type }) => type === 'currency')?.value ?? currency;
  }

  minorUnits(): number {
    const { currency } = this.config.value();
    const format = new Intl.NumberFormat('en', { style: 'currency', currency });
    return 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2);
  }
}
