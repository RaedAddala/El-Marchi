import { RenderMode, type ServerRoute } from '@angular/ssr';

/** A minute in a cache that many visitors share, and never in a browser. */
const PUBLIC_PAGE = { 'Cache-Control': 'public, max-age=0, s-maxage=60' };

export const serverRoutes: ServerRoute[] = [
  { path: ':locale/account/**', renderMode: RenderMode.Client },
  { path: ':locale/account', renderMode: RenderMode.Client },
  { path: ':locale', renderMode: RenderMode.Server, headers: PUBLIC_PAGE },
  { path: ':locale/products', renderMode: RenderMode.Server, headers: PUBLIC_PAGE },
  { path: ':locale/products/:slug', renderMode: RenderMode.Server, headers: PUBLIC_PAGE },
  { path: ':locale/categories/:slug', renderMode: RenderMode.Server, headers: PUBLIC_PAGE },
  { path: '**', renderMode: RenderMode.Server },
];
