import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import type { NavigationError } from '@angular/router';
import { Leaving } from './leaving';

const TRIED = 'loaded-anew';
const A_WHILE = 10_000;

/** After a release, open pages miss their files. Reloads once, in case it is another fault. */
export function loadAnew({ url }: NavigationError): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID)) || inject(Leaving).isUnderWay()) return;
  if (Date.now() - Number(window.sessionStorage.getItem(TRIED)) < A_WHILE) return;
  window.sessionStorage.setItem(TRIED, String(Date.now()));
  window.location.assign(url);
}
