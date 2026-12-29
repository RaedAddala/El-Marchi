import { DOCUMENT, inject } from '@angular/core';

/** Takes the secret out of the address and the history. Needs an injection context. */
export function takeLinkToken(): string {
  const window = inject(DOCUMENT).defaultView;
  if (!window) return '';
  const { hash, pathname, search } = window.location;
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
  if (token) window.history.replaceState(window.history.state, '', pathname + search);
  return token;
}
