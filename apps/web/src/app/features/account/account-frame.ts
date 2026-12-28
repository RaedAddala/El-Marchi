import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { leaveWhenSignedOut } from '../../core/guards';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { SideNav } from '../../ui/side-nav';

const PAGES = [
  { path: [], text: 'account.profile' },
  { path: ['orders'], text: 'orders.title' },
  { path: ['addresses'], text: 'address.title' },
  { path: ['security'], text: 'account.security' },
  { path: ['devices'], text: 'account.devices' },
  { path: ['activity'], text: 'account.activity' },
] as const;

@Component({
  selector: 'app-account-frame',
  imports: [RouterOutlet, SideNav, TranslocoPipe],
  host: { class: 'page block pt-10' },
  template: `
    @if (session.account(); as account) {
      <h1 class="text-page">{{ 'account.title' | transloco }}</h1>
      <p class="pb-8 text-quiet">{{ account.name }}</p>
      <div class="gap-x-14 md:grid md:grid-cols-[14rem_1fr]">
        <app-side-nav [label]="'account.title' | transloco" [pages]="pages()" />
        <div class="max-w-2xl"><router-outlet /></div>
      </div>
    }
  `,
})
export class AccountFrame {
  protected readonly session = inject(Session);
  private readonly language = inject(Language);
  private readonly texts = inject(TranslocoService);

  protected readonly pages = computed(() => {
    const home = this.language.home();
    return PAGES.map(({ path, text }) => ({
      text: this.texts.translate(text),
      link: home.concat('account', ...path),
      hasMore: path.length > 0,
    }));
  });

  constructor() {
    inject(Head).setTitle('account.title', { isPublic: false });
    leaveWhenSignedOut();
  }
}
