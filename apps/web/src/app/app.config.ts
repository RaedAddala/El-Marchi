import {
  type ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideClientHydration,
  withEventReplay,
  withHttpTransferCacheOptions,
} from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { ProblemTexts } from './core/i18n/problem-texts';
import { provideTexts } from './core/i18n/texts';
import { Session } from './core/session';
import { FIELD_ERROR_TEXT } from './ui/field-errors';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
    provideClientHydration(
      withEventReplay(),
      // What the server read goes to the browser with the page, also what must
      // not be cached: a page made for somebody signed in is never cached itself.
      withHttpTransferCacheOptions({ includeNonCacheableRequests: true }),
    ),
    provideTexts(),
    provideAppInitializer(() => inject(Session).ready()),
    { provide: FIELD_ERROR_TEXT, useFactory: () => inject(ProblemTexts).ofField },
  ],
};
