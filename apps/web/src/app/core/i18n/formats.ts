import { computed, inject, Service } from '@angular/core';
import { MAX_AMOUNT } from '@el-marchi/contracts';
import { translateSignal, TranslocoService } from '@jsverse/transloco';
import type { PaginationText } from '../../ui/pagination';
import { StoreConfigStore } from '../store-config';
import { Language } from './language';

/** Digits differ between Arabic countries, so the country is part of the tag. */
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
      timeZone: this.config.value().timeZone,
    });
    return format.format(new Date(iso));
  }

  day(day: string): string {
    return this.dates({ dateStyle: 'medium' }).format(new Date(day));
  }

  month(month: string): string {
    return this.dates({ month: 'long', year: 'numeric' }).format(new Date(month));
  }

  days(from: string, to: string): string {
    return this.dates({ dateStyle: 'medium' }).formatRange(new Date(from), new Date(to));
  }

  private dates(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return new Intl.DateTimeFormat(this.tag(), { ...options, timeZone: 'UTC' });
  }

  today(): string {
    const { timeZone } = this.config.value();
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  }

  currency(): string {
    const { currency } = this.config.value();
    const format = new Intl.NumberFormat(this.tag(), { style: 'currency', currency });
    return format.formatToParts(0).find(({ type }) => type === 'currency')?.value ?? currency;
  }

  toMinor(typed = ''): number | undefined {
    const text = typed.trim().replace(',', '.');
    if (!/^\d+(?:\.\d+)?$/.test(text)) return undefined;
    const amount = Math.round(Number(text) * this.minorUnits());
    return amount <= MAX_AMOUNT ? amount : undefined;
  }

  fromMinor(amount: number): string {
    const units = this.minorUnits();
    return (amount / units).toFixed(String(units).length - 1);
  }

  minorUnits(): number {
    const { currency } = this.config.value();
    const format = new Intl.NumberFormat('en', { style: 'currency', currency });
    return 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2);
  }
}
