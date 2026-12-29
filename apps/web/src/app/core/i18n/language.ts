import { isPlatformBrowser } from '@angular/common';
import { computed, DOCUMENT, inject, Service, PLATFORM_ID, REQUEST, signal } from '@angular/core';
import { findLocale, type Locale, LOCALE_COOKIE, LOCALES, negotiateLocale } from '@el-marchi/i18n';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

const A_YEAR_IN_SECONDS = 31_536_000;

function cookieFrom(cookies: string, name: string): string | undefined {
  const pair = cookies.split('; ').find((cookie) => cookie.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

export const languageName = (code: string): string => findLocale(code)?.name ?? code;

@Service()
export class Language {
  private readonly texts = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly isInBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly active = signal<Locale>(LOCALES[0]);

  readonly current = this.active.asReadonly();
  readonly code = (): string => this.active().code;
  readonly home = computed(() => ['/', this.code()]);

  async use(code: string): Promise<void> {
    const locale = findLocale(code);
    if (!locale) return;
    await firstValueFrom(this.texts.load(code));
    this.texts.setActiveLang(code);
    this.active.set(locale);
    this.document.documentElement.lang = locale.code;
    this.document.documentElement.dir = locale.dir;
  }

  async add(part: string): Promise<void> {
    await firstValueFrom(this.texts.load(`${part}/${this.code()}`));
  }

  negotiate(offered: readonly string[], defaultLocale: string): string {
    const cookies = this.isInBrowser ? this.document.cookie : this.request?.headers.get('cookie');
    const languages = this.isInBrowser
      ? this.document.defaultView?.navigator.languages.join(',')
      : this.request?.headers.get('accept-language');
    const signals = {
      cookie: cookieFrom(cookies ?? '', LOCALE_COOKIE),
      acceptLanguage: languages ?? undefined,
    };
    return negotiateLocale(signals, offered, defaultLocale);
  }

  remember(code: string): void {
    this.document.cookie = `${LOCALE_COOKIE}=${code}; Path=/; Max-Age=${A_YEAR_IN_SECONDS}; SameSite=Lax`;
  }
}
