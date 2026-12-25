import { RenderMode, type ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Rendered on the server for each request. Nothing is prerendered at build time yet.
  { path: '**', renderMode: RenderMode.Server },
];
