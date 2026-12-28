import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./account-frame').then((m) => m.AccountFrame),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./profile-page').then((m) => m.ProfilePage),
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
        path: 'addresses',
        loadComponent: () => import('./addresses-page').then((m) => m.AddressesPage),
      },
      {
        path: 'security',
        loadComponent: () => import('./security-page').then((m) => m.SecurityPage),
      },
      {
        path: 'devices',
        loadComponent: () => import('./devices-page').then((m) => m.DevicesPage),
      },
      {
        path: 'activity',
        loadComponent: () => import('./activity-page').then((m) => m.ActivityPage),
      },
    ],
  },
];
