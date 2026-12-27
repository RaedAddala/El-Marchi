import { PROBLEM_CODES } from '@el-marchi/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import send from 'send';
import { describeError, problem, problemOfStatus } from '../http/problem.js';
import { sendProblem } from '../http/problem.filter.js';
import { IMMUTABLE_CACHE_CONTROL } from './storage.driver.js';

export const MEDIA_PATH = '/media';

const FILE_HEADERS = ['ETag', 'Last-Modified', 'Accept-Ranges'] as const;

interface SendFailure {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
}

function failureOf(error: unknown): SendFailure {
  const { status, headers } = error as { status?: unknown; headers?: unknown };
  return {
    status: typeof status === 'number' && status >= 400 && status < 600 ? status : 500,
    headers: typeof headers === 'object' && headers !== null ? { ...headers } : {},
  };
}

/**
 * Express's own file server does what a JSON route does not: byte ranges, `ETag`,
 * `Last-Modified` and 304.
 */
export function mountLocalMedia(app: NestExpressApplication, root: string): void {
  app.use(MEDIA_PATH, (request: Request, response: Response, next: NextFunction) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      next();
      return;
    }

    const notFound = (): void => {
      sendProblem(request, response, problem(404, PROBLEM_CODES.notFound));
    };

    send(request, request.path, {
      root,
      // A stored key never starts with a dot; whatever else lies in the folder is not served.
      dotfiles: 'ignore',
      index: false,
      // Set below instead: `send` leaves a `Cache-Control` that is already there, and `no-store` is.
      cacheControl: false,
    })
      .on('headers', () => {
        response.setHeader('Cache-Control', IMMUTABLE_CACHE_CONTROL);
      })
      // A folder is not a file. Without this `send` would redirect to it with a slash.
      .on('directory', notFound)
      .on('error', (error: unknown) => {
        const failure = failureOf(error);
        // 403 is a path that leaves the folder: there is no such file either.
        if (failure.status === 404 || failure.status === 403) {
          notFound();
          return;
        }
        if (failure.status >= 500) {
          request.log.error({ err: describeError(error) }, 'A stored file could not be sent');
        }
        if (response.headersSent) {
          response.end();
          return;
        }
        // `send` has described the file before it refuses a range or a precondition. A refusal
        // with those headers would be believed for a year.
        for (const header of FILE_HEADERS) response.removeHeader(header);
        response.setHeader('Cache-Control', 'no-store');
        response.set(failure.headers);
        sendProblem(request, response, problemOfStatus(failure.status));
      })
      .pipe(response);
  });
}
