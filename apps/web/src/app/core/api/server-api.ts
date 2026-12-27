import {
  FetchBackend,
  HttpBackend,
  HttpErrorResponse,
  type HttpEvent,
  type HttpHeaders,
  type HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import {
  inject,
  Injectable,
  makeEnvironmentProviders,
  type EnvironmentProviders,
  REQUEST,
  REQUEST_CONTEXT,
  RESPONSE_INIT,
} from '@angular/core';
import { type Observable, tap } from 'rxjs';
import { API_ADDRESS } from '../../../server/settings';
import type { VisitContext } from '../visit-context';

/**
 * On behalf of the visitor: with their cookies and their address. Cookies that the API sets go
 * back with the page.
 */
@Injectable()
class ServerApi extends FetchBackend {
  private readonly visit = inject(REQUEST);
  private readonly context = inject(REQUEST_CONTEXT) as VisitContext | null;
  private readonly page = inject(RESPONSE_INIT);

  override handle(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    const { pathname, search } = new URL(request.url);
    let headers = request.headers;
    const cookies = this.visit?.headers.get('cookie');
    if (cookies) headers = headers.set('Cookie', cookies);
    if (this.context?.address) headers = headers.set('X-Forwarded-For', this.context.address);

    const url = new URL(pathname + search, API_ADDRESS).href;
    return super.handle(request.clone({ url, headers, timeout: 10_000 })).pipe(
      tap({
        next: (event) => {
          if (event instanceof HttpResponse) this.passCookiesOn(event.headers);
        },
        error: (error: unknown) => {
          if (!(error instanceof HttpErrorResponse)) return;
          this.passCookiesOn(error.headers);
          if (error.status !== 404) this.keepOutOfCaches();
        },
      }),
    );
  }

  /** Something is missing from the page that may be there a moment later. */
  private keepOutOfCaches(): void {
    const page = this.page?.headers;
    if (page instanceof Headers) page.set('Cache-Control', 'private, no-store');
  }

  private passCookiesOn(headers: HttpHeaders): void {
    const page = this.page?.headers;
    if (!(page instanceof Headers)) return;
    for (const cookie of headers.getAll('Set-Cookie') ?? []) page.append('Set-Cookie', cookie);
  }
}

export function provideServerApi(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: HttpBackend, useClass: ServerApi }]);
}
