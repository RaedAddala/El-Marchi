import { Component, computed, inject, linkedSignal } from '@angular/core';
import {
  securitySettingsSchema,
  type TwoFactorMode,
  twoFactorModeSchema,
} from '@el-marchi/contracts';
import { findLocale } from '@el-marchi/i18n';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { StoreConfigStore } from '../../core/store-config';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { injectActing } from './act';

@Component({
  selector: 'app-settings-page',
  imports: [Button, Notice, Skeleton, TranslocoPipe],
  template: `
    <h1 class="pb-8 text-section">{{ 'manage.pages.settings' | transloco }}</h1>
    <section class="max-w-xl pb-12">
      <h2 class="pb-3 text-2xl">{{ 'security.codesTitle' | transloco }}</h2>
      @if (security(); as settings) {
        @if (!settings.twoFactorAvailable) {
          <app-notice class="mb-4">{{ 'manage.settings.noMail' | transloco }}</app-notice>
        }
        <form method="post" (submit)="save($event)">
          <fieldset [disabled]="!settings.twoFactorAvailable" class="flex flex-col gap-2">
            <legend class="sr-only">{{ 'security.codesTitle' | transloco }}</legend>
            @for (mode of MODES; track mode) {
              <label class="choice" [class.opacity-60]="!settings.twoFactorAvailable">
                <input
                  type="radio"
                  name="twoFactor"
                  [value]="mode"
                  [checked]="mode === settings.twoFactor"
                />
                <span>
                  <span class="block font-medium">{{
                    'manage.settings.modes.' + mode | transloco
                  }}</span>
                  <span class="text-sm text-quiet">{{
                    'manage.settings.modesText.' + mode | transloco
                  }}</span>
                </span>
              </label>
            }
            <button appButton type="submit" [busy]="acting.isBusy()" class="mt-2 self-start">
              {{ 'common.save' | transloco }}
            </button>
          </fieldset>
        </form>
      } @else if (answer.error()) {
        <app-notice kind="danger">{{ 'problems.unknown' | transloco }}</app-notice>
      } @else {
        <app-skeleton class="h-64" />
      }
    </section>

    <section class="max-w-xl">
      <h2 class="pb-1 text-2xl">{{ 'manage.settings.store' | transloco }}</h2>
      <p class="pb-4 text-quiet">{{ 'manage.settings.storeText' | transloco }}</p>
      <dl class="border-t border-line">
        @for (fact of facts(); track fact.label) {
          <div class="flex flex-wrap justify-between gap-x-6 border-b border-line py-3">
            <dt class="text-quiet">{{ 'manage.settings.' + fact.label | transloco }}</dt>
            <dd class="font-medium">
              <bdi>{{ fact.text }}</bdi>
            </dd>
          </div>
        }
      </dl>
    </section>
  `,
})
export class SettingsPage {
  private readonly api = inject(Api);
  private readonly config = inject(StoreConfigStore);
  private readonly formats = inject(Formats);
  private readonly texts = inject(TranslocoService);
  protected readonly acting = injectActing();
  protected readonly MODES: readonly TwoFactorMode[] = twoFactorModeSchema.options;
  protected readonly answer = apiResource(securitySettingsSchema, () => ({
    path: '/settings/security',
  }));
  protected readonly security = linkedSignal(() => this.answer.value());

  protected readonly facts = computed(() => {
    const store = this.config.value();
    const nameOf = (code: string) => findLocale(code)?.name ?? code;
    const country = new Intl.DisplayNames(this.formats.tag(), { type: 'region' });
    const fact = (label: string, text: string) => ({ label, text });
    return [
      fact('name', store.name),
      fact('country', country.of(store.country) ?? store.country),
      fact('currency', store.currency),
      fact('timeZone', store.timeZone),
      fact('languages', store.locales.map(nameOf).join(' · ')),
      fact('mainLanguage', nameOf(store.defaultLocale)),
      fact('payment', store.paymentProviders.map((id) => this.nameOf(id)).join(' · ')),
      fact('mail', this.texts.translate(`manage.settings.mail${store.mailEnabled ? 'On' : 'Off'}`)),
    ];
  });

  private nameOf(provider: string): string {
    const isOffline = provider === 'manual';
    return this.texts.translate(isOffline ? 'manage.settings.byHand' : `payment.${provider}`);
  }

  protected async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const typed = new FormData(event.currentTarget as HTMLFormElement).get('twoFactor');
    const twoFactor = z.parse(twoFactorModeSchema, typed);
    await this.acting.run(async () => {
      const path = '/settings/security' as const;
      this.security.set(await this.api.send('PATCH', path, { twoFactor }, securitySettingsSchema));
    });
  }
}
