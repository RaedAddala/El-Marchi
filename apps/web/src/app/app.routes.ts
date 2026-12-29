import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { onlyFor, signedIn, signedOut, speakLocale } from './core/guards';
import { Language } from './core/i18n/language';
import { Shell } from './layout/shell';

/** False in production builds, which drops the gallery from the bundle. */
declare const ngDevMode: boolean;

const GALLERY: Routes = ngDevMode
  ? [{ path: 'gallery', loadComponent: () => import('./features/gallery/gallery-page') }]
  : [];

export const routes: Routes = [
  {
    path: ':locale',
    canActivate: [speakLocale],
    component: Shell,
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./features/catalog/home-page') },
      {
        path: 'products',
        data: { isNext: true },
        loadComponent: () => import('./features/catalog/list-page'),
      },
      { path: 'categories/:slug', loadComponent: () => import('./features/catalog/list-page') },
      {
        path: 'products/:slug',
        data: { isNext: true },
        loadComponent: () => import('./features/catalog/product-page'),
      },
      { path: 'cart', loadComponent: () => import('./features/cart/cart-page') },
      {
        path: 'checkout',
        canActivate: [signedIn],
        loadComponent: () => import('./features/checkout/checkout-page'),
      },
      {
        path: 'account',
        canActivate: [signedIn],
        loadChildren: () => import('./features/account/account.routes'),
      },
      {
        path: 'manage',
        canMatch: [onlyFor('admin', 'manager', 'seller')],
        canActivate: [
          signedIn,
          () =>
            inject(Language)
              .add('manage')
              .then(() => true),
        ],
        runGuardsAndResolvers: 'always',
        loadChildren: () => import('./features/manage/manage.routes'),
      },
      ...GALLERY,
      {
        path: 'sign-in',
        canActivate: [signedOut],
        loadComponent: () => import('./features/auth/sign-in-page'),
      },
      {
        path: 'register',
        canActivate: [signedOut],
        loadComponent: () => import('./features/auth/register-page'),
      },
      { path: 'confirm-email', loadComponent: () => import('./features/auth/confirm-email-page') },
      {
        path: 'forgot-password',
        loadComponent: () => import('./features/auth/forgot-password-page'),
      },
      {
        path: 'reset-password',
        loadComponent: () => import('./features/auth/reset-password-page'),
      },
      { path: '**', loadComponent: () => import('./core/not-found-page') },
    ],
  },
  { path: '**', canActivate: [speakLocale], children: [] },
];
