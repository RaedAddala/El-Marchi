import { CSRF_HEADER, CSRF_HEADER_VALUE, PROBLEM_CODES } from '@el-marchi/contracts';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { InjectConfig, type Config } from '../config/config.js';
import { routeContractOf } from '../http/contract.js';
import { ProblemException } from '../http/problem.js';

const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

/** Public routes too: signing somebody in to a foreign account is also an attack. */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@InjectConfig() private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const { upload, webhook } = routeContractOf(context.getHandler());
    if (SAFE_METHODS.includes(request.method) || webhook) return true;

    if (!this.isSameOrigin(request) || request.get(CSRF_HEADER) !== CSRF_HEADER_VALUE) {
      throw new ProblemException(403, PROBLEM_CODES.csrfRejected);
    }
    // A form cannot send JSON, and only upload routes accept the one kind that carries files.
    const expected = upload ? 'multipart/form-data' : 'application/json';
    if (hasBody(request) && !request.is(expected)) {
      throw new ProblemException(415, PROBLEM_CODES.unsupportedMediaType);
    }
    return true;
  }

  /** No page can forge `Sec-Fetch-Site`; clients without it send `Origin`. */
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
