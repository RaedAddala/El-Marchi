import { inject } from '@angular/core';
import type { Routes } from '@angular/router';
import { onlyFor, signedIn, signedOut, speakLocale } from './core/guards';
import { Language } from './core/i18n/language';
import { Shell } from './layout/shell';

/** Set by the Angular build: false in production, where the branch below is left out of the bundle. */
declare const ngDevMode: boolean;

const GALLERY: Routes = ngDevMode
  ? [
      {
        path: 'gallery',
        loadComponent: () => import('./features/gallery/gallery-page').then((m) => m.GalleryPage),
      },
    ]
  : [];

export const routes: Routes = [
  {
    path: ':locale',
    canActivate: [speakLocale],
    component: Shell,
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./features/catalog/home-page').then((m) => m.HomePage),
      },
      {
        path: 'products',
        data: { isNext: true },
        loadComponent: () => import('./features/catalog/list-page').then((m) => m.ListPage),
      },
      {
        path: 'categories/:slug',
        loadComponent: () => import('./features/catalog/list-page').then((m) => m.ListPage),
      },
      {
        path: 'products/:slug',
        data: { isNext: true },
        loadComponent: () => import('./features/catalog/product-page').then((m) => m.ProductPage),
      },
      {
        path: 'cart',
        loadComponent: () => import('./features/cart/cart-page').then((m) => m.CartPage),
      },
      {
        path: 'checkout',
        canActivate: [signedIn],
        loadComponent: () =>
          import('./features/checkout/checkout-page').then((m) => m.CheckoutPage),
      },
      {
        path: 'account',
        canActivate: [signedIn],
        loadChildren: () => import('./features/account/account.routes').then((m) => m.routes),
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
        // Another language is another file of texts.
        runGuardsAndResolvers: 'always',
        loadChildren: () => import('./features/manage/manage.routes').then((m) => m.routes),
      },
      ...GALLERY,
      {
        path: 'sign-in',
        canActivate: [signedOut],
        loadComponent: () => import('./features/auth/sign-in-page').then((m) => m.SignInPage),
      },
      {
        path: 'register',
        canActivate: [signedOut],
        loadComponent: () => import('./features/auth/register-page').then((m) => m.RegisterPage),
      },
      {
        path: 'confirm-email',
        loadComponent: () =>
          import('./features/auth/confirm-email-page').then((m) => m.ConfirmEmailPage),
      },
      {
        path: 'forgot-password',
        loadComponent: () =>
          import('./features/auth/forgot-password-page').then((m) => m.ForgotPasswordPage),
      },
      {
        path: 'reset-password',
        loadComponent: () =>
          import('./features/auth/reset-password-page').then((m) => m.ResetPasswordPage),
      },
      {
        path: '**',
        loadComponent: () => import('./core/not-found-page').then((m) => m.NotFoundPage),
      },
    ],
  },
  { path: '**', canActivate: [speakLocale], children: [] },
];
