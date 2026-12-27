import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { Language } from './i18n/language';
import { Session } from './session';
import { StoreConfigStore } from './store-config';

export const speakLocale: CanActivateFn = async (route, state) => {
  const config = inject(StoreConfigStore);
  const language = inject(Language);
  const router = inject(Router);
  await config.ready();

  const { locales, defaultLocale } = config.value();
  const named = route.paramMap.get('locale') ?? '';
  if (locales.includes(named)) {
    await language.use(named);
    return true;
  }
  const target = router.parseUrl(state.url);
  const path = target.root.children['primary']?.segments.map((segment) => segment.path) ?? [];
  const { queryParams, fragment } = target;
  return router.createUrlTree(['/', language.negotiate(locales, defaultLocale), ...path], {
    queryParams,
    ...(fragment !== null && { fragment }),
  });
};

export const signedIn: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const language = inject(Language);
  const router = inject(Router);
  await session.ready();
  if (session.isSignedIn()) return true;
  return router.createUrlTree(language.home().concat('sign-in'), {
    queryParams: { returnTo: state.url },
  });
};

export const signedOut: CanActivateFn = async () => {
  const session = inject(Session);
  const language = inject(Language);
  const router = inject(Router);
  await session.ready();
  return !session.isSignedIn() || router.createUrlTree(language.home());
};

/** Anything but an address inside this store leads to the home page. */
export function safeReturn(address: string | undefined, locale: string): string {
  return address !== undefined && /^\/(?![/\\])/.test(address) ? address : `/${locale}`;
}
