import { CSRF_HEADER, CSRF_HEADER_VALUE, PROBLEM_CODES } from '@el-marchi/contracts';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { InjectConfig, type Config } from '../config/config.js';
import { routeContractOf } from '../http/contract.js';
import { ProblemException } from '../http/problem.js';

const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

/**
 * A browser adds the visitor's cookies to a request whichever site started it. Public routes
 * too: signing someone in to an account that is not theirs is an attack of the same kind.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@InjectConfig() private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const { upload, webhook } = routeContractOf(context.getHandler());
    // It does nothing for whoever is signed in, so there is nothing to borrow a cookie for.
    if (SAFE_METHODS.includes(request.method) || webhook) return true;

    if (!this.isSameOrigin(request) || request.get(CSRF_HEADER) !== CSRF_HEADER_VALUE) {
      throw new ProblemException(403, PROBLEM_CODES.csrfRejected);
    }
    // A form can send three kinds of body, and JSON is none of them. One of the
    // three carries a file, and only a route that takes one accepts it.
    const expected = upload ? 'multipart/form-data' : 'application/json';
    if (hasBody(request) && !request.is(expected)) {
      throw new ProblemException(415, PROBLEM_CODES.unsupportedMediaType);
    }
    return true;
  }

  /**
   * No page can write this header. Browsers from before it, and clients that are not browsers,
   * name the origin instead.
   */
  private isSameOrigin(request: Request): boolean {
    const site = request.get('sec-fetch-site');
    if (site !== undefined) return site === 'same-origin';
    return request.get('origin') === this.config.publicOrigin;
  }
}

function hasBody(request: Request): boolean {
  return (
    request.get('transfer-encoding') !== undefined || Number(request.get('content-length') ?? 0) > 0
  );
}
