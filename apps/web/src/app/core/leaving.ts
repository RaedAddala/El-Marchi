import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service } from '@angular/core';

/** What starts by leaving can end in a download, and the page stays. */
const A_WHILE = 10_000;

/** Firefox cancels what a page still loads when it is left, and tells the page that it failed. */
@Service()
export class Leaving {
  private since = 0;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    window.addEventListener('beforeunload', () => {
      this.since = Date.now();
    });
  }

  isUnderWay(): boolean {
    return Date.now() - this.since < A_WHILE;
  }
}
