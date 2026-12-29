import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { leaveWhenSignedOut } from '../../core/guards';
import { Head } from '../../core/head';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { Notice } from '../../ui/notice';
import { SideNav } from '../../ui/side-nav';
import { OwnShop } from './own-shop';

const EVERYBODY = ['overview', 'orders', 'products', 'sales'];
const SELLERS = ['delivery'];
const STAFF = ['categories', 'shops', 'refunds', 'users'];
const ADMINISTRATORS = ['log', 'jobs', 'settings'];

@Component({
  selector: 'app-manage-frame',
  imports: [Notice, RouterOutlet, SideNav, TranslocoPipe],
  providers: [OwnShop],
  host: { class: 'page block pt-6 pb-20' },
  template: `
    @if (session.isWorking()) {
      <div class="gap-x-10 md:grid md:grid-cols-[13rem_minmax(0,1fr)]">
        <app-side-nav
          [label]="'manage.title' | transloco"
          [home]="home()"
          [pages]="pages()"
          class="md:border-e md:border-line"
        />
        <div>
          @if (own.isMissing()) {
            <app-notice kind="danger">{{ 'manage.problems.no_shop' | transloco }}</app-notice>
          } @else {
            <router-outlet />
          }
        </div>
      </div>
    }
  `,
})
export default class ManageFrame {
  protected readonly own = inject(OwnShop);
  protected readonly session = inject(Session);
  private readonly language = inject(Language);
  private readonly texts = inject(TranslocoService);

  protected readonly home = computed(() => this.language.home().concat('manage'));
  protected readonly pages = computed(() => {
    const names = [
      ...EVERYBODY,
      ...(this.session.isStaff() ? STAFF : SELLERS),
      ...(this.session.has('admin') ? ADMINISTRATORS : []),
    ];
    return names.map((name) => ({
      text: this.texts.translate(`manage.pages.${name}`),
      path: name === 'overview' ? '' : name,
    }));
  });

  constructor() {
    inject(Head).setTitle('manage.title', { isPublic: false });
    leaveWhenSignedOut();
  }
}
