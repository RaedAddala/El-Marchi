import type { Routes } from '@angular/router';
import { onlyFor } from '../../core/guards';

const staff = { canMatch: [onlyFor('admin', 'manager')] };
const admin = { canMatch: [onlyFor('admin')] };

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./manage-frame').then((m) => m.ManageFrame),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./overview-page').then((m) => m.OverviewPage),
      },
      {
        path: 'orders',
        loadComponent: () => import('./orders-page').then((m) => m.OrdersPage),
      },
      {
        path: 'orders/:id',
        loadComponent: () => import('./order-page').then((m) => m.OrderPage),
      },
      {
        path: 'products',
        loadComponent: () => import('./products-page').then((m) => m.ProductsPage),
      },
      {
        path: 'products/:id',
        loadComponent: () => import('./product-page').then((m) => m.ProductPage),
      },
      {
        path: 'sales',
        loadComponent: () => import('./sales-page').then((m) => m.SalesPage),
      },
      {
        path: 'delivery',
        loadComponent: () => import('./delivery-page').then((m) => m.DeliveryPage),
      },
      {
        ...staff,
        path: 'categories',
        loadComponent: () => import('./categories-page').then((m) => m.CategoriesPage),
      },
      {
        ...staff,
        path: 'shops',
        loadComponent: () => import('./shops-page').then((m) => m.ShopsPage),
      },
      {
        ...staff,
        path: 'shops/:id',
        loadComponent: () => import('./shop-page').then((m) => m.ShopPage),
      },
      {
        ...staff,
        path: 'refunds',
        loadComponent: () => import('./refunds-page').then((m) => m.RefundsPage),
      },
      {
        ...staff,
        path: 'users',
        loadComponent: () => import('./users-page').then((m) => m.UsersPage),
      },
      {
        ...staff,
        path: 'users/:id',
        loadComponent: () => import('./user-page').then((m) => m.UserPage),
      },
      {
        ...admin,
        path: 'log',
        loadComponent: () => import('./log-page').then((m) => m.LogPage),
      },
      {
        ...admin,
        path: 'jobs',
        loadComponent: () => import('./jobs-page').then((m) => m.JobsPage),
      },
      {
        ...admin,
        path: 'settings',
        loadComponent: () => import('./settings-page').then((m) => m.SettingsPage),
      },
    ],
  },
];
