import { PROBLEM_CODES, PROBLEM_CONTENT_TYPE, type Problem } from '@el-marchi/contracts';
import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { describeError, problem, toProblem } from './problem.js';
import { requestIdOf } from './request-id.js';

/**
 * The path the client asked for, without its query string. Not `request.path`:
 * inside the router that answers an unknown path under the prefix, that one
 * has lost the prefix.
 */
function pathOf(request: Request): string {
  return request.originalUrl.split('?', 1)[0] ?? '';
}

/** Sends a problem as RFC 9457 JSON, stamped with the request it belongs to. */
export function sendProblem(request: Request, response: Response, body: Problem): void {
  const requestId = requestIdOf(request);
  response
    .status(body.status)
    .type(PROBLEM_CONTENT_TYPE)
    .json({ ...body, instance: pathOf(request), ...(requestId && { requestId }) });
}

/**
 * Answers a path that no route claimed. Mounted after every route, it covers
 * the paths outside the API's prefix, which the framework would otherwise
 * answer with an HTML page.
 */
export function notFoundFallback(request: Request, response: Response, next: NextFunction): void {
  if (response.headersSent) {
    next();
    return;
  }
  sendProblem(request, response, problem(404, PROBLEM_CODES.notFound));
}

/** Every error leaves the API through here, as problem JSON with a `code`. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(ProblemFilter.name);
  }

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const body = toProblem(error);

    if (body.status >= 500) {
      // Not under `code`: the log redacts that name, which is also that of a one-time code.
      this.logger.error({ err: describeError(error), problem: body.code }, 'Request failed');
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    sendProblem(request, response, body);
  }
}
