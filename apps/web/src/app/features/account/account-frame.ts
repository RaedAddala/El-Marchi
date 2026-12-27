import { Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';

const PAGES = [
  { path: [], text: 'account.profile' },
  { path: ['security'], text: 'account.security' },
  { path: ['devices'], text: 'account.devices' },
  { path: ['activity'], text: 'account.activity' },
] as const;

@Component({
  selector: 'app-account-frame',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslocoPipe],
  host: { class: 'page block pt-10' },
  template: `
    @if (session.account(); as account) {
      <h1 class="text-page">{{ 'account.title' | transloco }}</h1>
      <p class="pb-8 text-quiet">{{ account.name }}</p>
      <div class="gap-x-14 md:grid md:grid-cols-[14rem_1fr]">
        <nav
          [attr.aria-label]="'account.title' | transloco"
          class="mb-8 overflow-x-auto border-b border-line md:mb-0 md:border-b-0"
        >
          <ul class="flex md:flex-col">
            @for (page of pages(); track page.text) {
              <li>
                <a
                  [routerLink]="page.link"
                  routerLinkActive
                  [routerLinkActiveOptions]="{ exact: true }"
                  ariaCurrentWhenActive="page"
                  class="flex min-h-12 items-center border-b-2 border-transparent px-3 whitespace-nowrap hover:text-action aria-[current=page]:border-action aria-[current=page]:font-semibold md:border-s-2 md:border-b-0"
                  >{{ page.text | transloco }}</a
                >
              </li>
            }
          </ul>
        </nav>
        <div class="max-w-2xl"><router-outlet /></div>
      </div>
    }
  `,
})
export class AccountFrame {
  protected readonly session = inject(Session);
  private readonly language = inject(Language);

  protected readonly pages = computed(() =>
    PAGES.map(({ path, text }) => ({
      text,
      link: this.language.home().concat('account', ...path),
    })),
  );

  constructor() {
    const router = inject(Router);
    inject(Head).setTitle('account.title', { isPublic: false });
    // The session can end while someone looks at the page: here, or on another device.
    effect(() => {
      if (this.session.isSignedIn()) return;
      void router.navigate(this.language.home().concat('sign-in'), {
        queryParams: { returnTo: router.url },
      });
    });
  }
}
