import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Categories } from '../core/categories';
import { Language } from '../core/i18n/language';
import { ProblemTexts } from '../core/i18n/problem-texts';
import { problemOf } from '../core/api/problem';
import { Session } from '../core/session';
import { StoreConfigStore } from '../core/store-config';
import { Icon } from '../ui/icon';
import { Menu } from '../ui/menu';
import { Toasts } from '../ui/toast';
import { LanguageLinks } from './language-links';

@Component({
  selector: 'app-header',
  imports: [Icon, LanguageLinks, Menu, RouterLink, RouterLinkActive, TranslocoPipe],
  templateUrl: './header.html',
})
export class Header {
  protected readonly session = inject(Session);
  protected readonly config = inject(StoreConfigStore);
  protected readonly language = inject(Language);
  protected readonly categories = inject(Categories);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly texts = inject(TranslocoService);
  private readonly problems = inject(ProblemTexts);

  protected async search(event: Event, q: string): Promise<void> {
    event.preventDefault();
    const words = q.trim();
    await this.router.navigate([...this.language.home(), 'products'], {
      queryParams: words === '' ? {} : { q: words },
    });
  }

  protected async signOut(): Promise<void> {
    try {
      await this.session.signOut();
      this.toasts.show('success', this.texts.translate('header.signedOut'));
      await this.router.navigate(this.language.home());
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
    }
  }
}
