import { Service } from '@angular/core';
import type { PreloadingStrategy, Route } from '@angular/router';
import { catchError, EMPTY, type Observable } from 'rxjs';

@Service()
export class PreloadShop implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return route.data?.['isNext'] ? load().pipe(catchError(() => EMPTY)) : EMPTY;
  }
}
