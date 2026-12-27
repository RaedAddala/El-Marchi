import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import type { NavigationError } from '@angular/router';
import { Leaving } from './leaving';

const TRIED = 'loaded-anew';
const A_WHILE = 10_000;

/**
 * After a new version is put online, a page opened before asks for files that are gone. Loading
 * the address in full brings the new version; once, because the fault may be another one.
 */
export function loadAnew({ url }: NavigationError): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID)) || inject(Leaving).isUnderWay()) return;
  if (Date.now() - Number(window.sessionStorage.getItem(TRIED)) < A_WHILE) return;
  window.sessionStorage.setItem(TRIED, String(Date.now()));
  window.location.assign(url);
}
