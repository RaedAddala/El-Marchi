import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service } from '@angular/core';

const A_WHILE = 10_000;

/** Firefox reports requests that leaving the page cancels as failed. */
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
