import {
  afterRenderEffect,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { StepUp } from '../core/api/step-up';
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
      class="sr-only z-50 rounded-control bg-action px-4 py-3 text-on-action focus:not-sr-only focus:absolute focus:inset-s-4 focus:top-4"
      >{{ 'common.skip' | transloco }}</a
    >
    <app-header [isAtWork]="isAtWork()" />
    <main #content id="content" tabindex="-1" class="grow outline-none">
      @if (config.hasFailed()) {
        <app-error-page />
      } @else {
        <router-outlet />
      }
    </main>
    @if (!isAtWork()) {
      <app-footer />
    }
    @defer (when stepUp.isAsked()) {
      <app-step-up-dialog />
    }
    <app-toast-outlet [closeLabel]="'common.close' | transloco" />
  `,
})
export class Shell {
  protected readonly config = inject(StoreConfigStore);
  protected readonly stepUp = inject(StepUp);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');

  private readonly navigation = inject(Router).lastSuccessfulNavigation;
  private readonly path = computed(() => this.navigation()?.finalUrl?.toString().split(/[?#]/)[0]);
  protected readonly isAtWork = computed(() => this.path()?.split('/')[2] === 'manage');

  constructor() {
    let before: string | undefined;
    // A new page is read out from its start. Another filter or tab of the same page is not one.
    afterRenderEffect(() => {
      const now = this.path();
      if (before !== undefined && before !== now) this.focusContent();
      before = now;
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
