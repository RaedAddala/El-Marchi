import { isPlatformBrowser } from '@angular/common';
import { DOCUMENT, ErrorHandler, inject, PLATFORM_ID, Service } from '@angular/core';
import { type ClientError, CSRF_HEADER, CSRF_HEADER_VALUE } from '@el-marchi/contracts';
import { ApiProblem } from './api/problem';
import { Leaving } from './leaving';

/** A fault that repeats itself says nothing new. */
const MOST = 5;

/** Tells the store of faults in the browser; nobody else would. */
@Service()
export class FaultReporter extends ErrorHandler {
  private readonly document = inject(DOCUMENT);
  private readonly isInBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly leaving = inject(Leaving);
  private reported = 0;

  override handleError(error: unknown): void {
    if (this.leaving.isUnderWay()) return;
    super.handleError(error);
    // What the API refused, it knows of itself.
    if (!this.isInBrowser || error instanceof ApiProblem || this.reported >= MOST) return;
    this.reported += 1;
    const { message, stack = '' } = error instanceof Error ? error : new Error(String(error));
    const main = this.document.querySelector<HTMLScriptElement>('script[src*="main"]');
    const fault: ClientError = {
      message: message.slice(0, 300),
      stack: stack.slice(0, 2000),
      page: this.document.location.pathname.slice(0, 300),
      version: main?.src.split('/').at(-1)?.slice(0, 100) ?? '',
    };
    // Not by the client of the app, which may be what failed. Sent also while the page closes.
    fetch('/api/v1/client-errors', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', [CSRF_HEADER]: CSRF_HEADER_VALUE },
      body: JSON.stringify(fault),
    }).catch(() => undefined);
  }
}
