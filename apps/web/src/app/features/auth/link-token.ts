import { DOCUMENT, inject } from '@angular/core';

/**
 * After the `#`, a browser sends the secret to no server. It is taken out of the address, so
 * the history does not keep it. Call it where `inject` works.
 */
export function takeLinkToken(): string {
  const window = inject(DOCUMENT).defaultView;
  if (!window) return '';
  const { hash, pathname, search } = window.location;
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
  if (token) window.history.replaceState(window.history.state, '', pathname + search);
  return token;
}
