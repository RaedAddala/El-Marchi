import { RenderMode, type ServerRoute } from '@angular/ssr';

/** A minute in a cache that many visitors share, and never in a browser. */
const PUBLIC_PAGE = { 'Cache-Control': 'public, max-age=0, s-maxage=60' };
/** After it an old copy may be shown while a new one is fetched. Not where price and stock count. */
const PUBLIC_LIST = {
  'Cache-Control': `${PUBLIC_PAGE['Cache-Control']}, stale-while-revalidate=300`,
};

export const serverRoutes: ServerRoute[] = [
  { path: ':locale', renderMode: RenderMode.Server, headers: PUBLIC_LIST },
  { path: ':locale/products', renderMode: RenderMode.Server, headers: PUBLIC_LIST },
  { path: ':locale/products/:slug', renderMode: RenderMode.Server, headers: PUBLIC_PAGE },
  { path: ':locale/categories/:slug', renderMode: RenderMode.Server, headers: PUBLIC_LIST },
  { path: '**', renderMode: RenderMode.Server },
];
