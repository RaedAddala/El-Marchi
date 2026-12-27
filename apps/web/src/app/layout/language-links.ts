import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { findLocale } from '@el-marchi/i18n';
import { Language } from '../core/i18n/language';
import { StoreConfigStore } from '../core/store-config';

@Component({
  selector: 'app-language-links',
  imports: [RouterLink],
  template: `
    <ul>
      @for (locale of locales(); track locale.code) {
        <li>
          <a
            [routerLink]="locale.link"
            queryParamsHandling="preserve"
            [preserveFragment]="true"
            [attr.lang]="locale.code"
            [attr.hreflang]="locale.code"
            [attr.aria-current]="locale.code === language.code() ? 'true' : null"
            (click)="language.remember(locale.code)"
            class="flex min-h-11 items-center px-4 hover:underline aria-[current=true]:font-semibold"
            >{{ locale.name }}</a
          >
        </li>
      }
    </ul>
  `,
})
export class LanguageLinks {
  protected readonly language = inject(Language);
  private readonly config = inject(StoreConfigStore);
  private readonly router = inject(Router);

  protected readonly locales = computed(() => {
    // Read so that the links follow the page.
    this.router.lastSuccessfulNavigation();
    const segments = this.router.parseUrl(this.router.url).root.children['primary']?.segments ?? [];
    const rest = segments.slice(1).map(({ path }) => path);
    return this.config.value().locales.map((code) => ({
      code,
      name: findLocale(code)?.name ?? code,
      link: ['/', code, ...rest],
    }));
  });
}
