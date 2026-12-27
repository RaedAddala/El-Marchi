import { Component, type ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter, map, pairwise } from 'rxjs';
import { StoreConfigStore } from '../core/store-config';
import { ToastOutlet } from '../ui/toast';
import { ErrorPage } from './error-page';
import { Footer } from './footer';
import { Header } from './header';
import { StepUpDialog } from './step-up-dialog';

@Component({
  selector: 'app-shell',
  imports: [ErrorPage, Footer, Header, RouterOutlet, StepUpDialog, ToastOutlet, TranslocoPipe],
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <a
      href="#content"
      (click)="skip($event)"
      class="sr-only z-50 rounded-control bg-action px-4 py-3 text-on-action focus:not-sr-only focus:absolute focus:start-4 focus:top-4"
      >{{ 'common.skip' | transloco }}</a
    >
    <app-header />
    <main #content id="content" tabindex="-1" class="grow outline-none">
      @if (config.hasFailed()) {
        <app-error-page />
      } @else {
        <router-outlet />
      }
    </main>
    <app-footer />
    <app-step-up-dialog />
    <app-toast-outlet [closeLabel]="'common.close' | transloco" />
  `,
})
export class Shell {
  protected readonly config = inject(StoreConfigStore);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  constructor() {
    // A new page is read out from its start. Another filter or tab of the same page is not one.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        map(({ urlAfterRedirects }) => urlAfterRedirects.split(/[?#]/)[0]),
        pairwise(),
        filter(([before, after]) => before !== after),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.focusContent();
      });
  }

  protected skip(event: Event): void {
    event.preventDefault();
    this.focusContent();
  }

  private focusContent(): void {
    this.content().nativeElement.focus({ preventScroll: true });
  }
}
