import { Service } from '@angular/core';
import type { PreloadingStrategy, Route } from '@angular/router';
import { catchError, EMPTY, type Observable } from 'rxjs';

/** Fetches the files of the pages nearly everybody opens next, once the first page is there. */
@Service()
export class PreloadShop implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    // Failed or cancelled: it is fetched when it is needed.
    return route.data?.['isNext'] ? load().pipe(catchError(() => EMPTY)) : EMPTY;
  }
}
