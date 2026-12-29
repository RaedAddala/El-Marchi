import { Component, inject, input } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { injectActing } from '../core/act';
import { CartStore } from '../core/cart';
import { Categories } from '../core/categories';
import { Language } from '../core/i18n/language';
import { Session } from '../core/session';
import { StoreConfigStore } from '../core/store-config';
import { Icon } from '../ui/icon';
import { Menu } from '../ui/menu';
import { LanguageLinks } from './language-links';
import { SearchBox } from './search-box';

@Component({
  selector: 'app-header',
  imports: [Icon, LanguageLinks, Menu, RouterLink, RouterLinkActive, SearchBox, TranslocoPipe],
  templateUrl: './header.html',
})
export class Header {
  readonly isAtWork = input(false);
  protected readonly cart = inject(CartStore);
  protected readonly session = inject(Session);
  protected readonly config = inject(StoreConfigStore);
  protected readonly language = inject(Language);
  protected readonly categories = inject(Categories);
  private readonly router = inject(Router);
  private readonly acting = injectActing();

  protected async signOut(): Promise<void> {
    const leave = () => this.router.navigate(this.language.home());
    await this.acting.run(() => this.session.end('/auth/logout', leave), 'header.signedOut');
  }
}
