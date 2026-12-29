import type { Routes } from '@angular/router';

const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./account-frame'),
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./profile-page') },
      { path: 'orders', loadComponent: () => import('./orders-page') },
      { path: 'orders/:id', loadComponent: () => import('./order-page') },
      { path: 'addresses', loadComponent: () => import('./addresses-page') },
      { path: 'security', loadComponent: () => import('./security-page') },
      { path: 'devices', loadComponent: () => import('./devices-page') },
      { path: 'activity', loadComponent: () => import('./activity-page') },
    ],
  },
];

export default routes;
