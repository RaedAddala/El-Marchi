import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Categories } from '../core/categories';
import { Language } from '../core/i18n/language';
import { StoreConfigStore } from '../core/store-config';
import { LanguageLinks } from './language-links';

@Component({
  selector: 'app-footer',
  imports: [LanguageLinks, RouterLink, TranslocoPipe],
  template: `
    <footer class="mt-20 bg-band-deep text-on-band">
      <div class="page flex flex-wrap justify-between gap-x-16 gap-y-10 py-12">
        <div>
          <p class="font-display text-[1.75rem] font-semibold">{{ config.value().name }}</p>
          <p class="pt-2 text-on-band-quiet">{{ 'footer.tagline' | transloco }}</p>
        </div>
        <nav [attr.aria-labelledby]="'footer-shop'">
          <h2 id="footer-shop" class="pb-2 text-lg">{{ 'footer.shop' | transloco }}</h2>
          <ul class="gap-x-10 sm:columns-2">
            <li>
              <a
                [routerLink]="language.home().concat('products')"
                class="flex min-h-11 items-center hover:underline"
                >{{ 'list.everything' | transloco }}</a
              >
            </li>
            @for (department of categories.departments(); track department.id) {
              <li>
                <a
                  [routerLink]="language.home().concat('categories', department.slug)"
                  class="flex min-h-11 items-center hover:underline"
                  >{{ department.name }}</a
                >
              </li>
            }
          </ul>
        </nav>
        <nav [attr.aria-labelledby]="'footer-languages'">
          <h2 id="footer-languages" class="pb-2 text-lg">{{ 'footer.languages' | transloco }}</h2>
          <app-language-links class="-mx-4 block" />
        </nav>
      </div>
    </footer>
  `,
})
export class Footer {
  protected readonly config = inject(StoreConfigStore);
  protected readonly categories = inject(Categories);
  protected readonly language = inject(Language);
}
