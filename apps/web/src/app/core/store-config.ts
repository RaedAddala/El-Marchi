import { computed, inject, Injectable, signal } from '@angular/core';
import { type StoreConfig, storeConfigSchema } from '@el-marchi/contracts';
import { LOCALES } from '@el-marchi/i18n';
import { Api } from './api/api';

const UNKNOWN: StoreConfig = {
  name: 'El-Marchi',
  currency: 'TND',
  country: 'TN',
  locales: LOCALES.map(({ code }) => code),
  defaultLocale: LOCALES[0].code,
  mailEnabled: false,
  twoFactor: 'off',
  paymentProviders: [],
};

@Injectable({ providedIn: 'root' })
export class StoreConfigStore {
  private readonly api = inject(Api);
  private readonly loaded = signal<StoreConfig | undefined>(undefined);
  private loading: Promise<void> | undefined;

  readonly value = computed(() => this.loaded() ?? UNKNOWN);
  readonly hasFailed = signal(false);

  ready(): Promise<void> {
    this.loading ??= this.api.get('/config', storeConfigSchema).then(
      (config) => {
        this.loaded.set(config);
      },
      () => {
        this.hasFailed.set(true);
      },
    );
    return this.loading;
  }
}
