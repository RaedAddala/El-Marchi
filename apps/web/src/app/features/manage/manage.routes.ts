import type { Routes } from '@angular/router';
import { onlyFor } from '../../core/guards';

const staff = { canMatch: [onlyFor('admin', 'manager')] };
const admin = { canMatch: [onlyFor('admin')] };

const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./manage-frame'),
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./overview-page') },
      { path: 'orders', loadComponent: () => import('./orders-page') },
      { path: 'orders/:id', loadComponent: () => import('./order-page') },
      { path: 'products', loadComponent: () => import('./products-page') },
      { path: 'products/:id', loadComponent: () => import('./product-page') },
      { path: 'sales', loadComponent: () => import('./sales-page') },
      { path: 'delivery', loadComponent: () => import('./delivery-page') },
      { ...staff, path: 'categories', loadComponent: () => import('./categories-page') },
      { ...staff, path: 'shops', loadComponent: () => import('./shops-page') },
      { ...staff, path: 'shops/:id', loadComponent: () => import('./shop-page') },
      { ...staff, path: 'refunds', loadComponent: () => import('./refunds-page') },
      { ...staff, path: 'users', loadComponent: () => import('./users-page') },
      { ...staff, path: 'users/:id', loadComponent: () => import('./user-page') },
      { ...admin, path: 'log', loadComponent: () => import('./log-page') },
      { ...admin, path: 'jobs', loadComponent: () => import('./jobs-page') },
      { ...admin, path: 'settings', loadComponent: () => import('./settings-page') },
    ],
  },
];

export default routes;
