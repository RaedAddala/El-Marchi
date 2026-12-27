import { PROBLEM_CODES, PROBLEM_CONTENT_TYPE, type Problem } from '@el-marchi/contracts';
import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { describeError, problem, ProblemException, toProblem } from './problem.js';
import { requestIdOf } from './request-id.js';

/** Not `request.path`: for an unknown path under the prefix, that one has lost the prefix. */
function pathOf(request: Request): string {
  return request.originalUrl.split('?', 1)[0] ?? '';
}

export function sendProblem(request: Request, response: Response, body: Problem): void {
  const requestId = requestIdOf(request);
  response
    .status(body.status)
    .type(PROBLEM_CONTENT_TYPE)
    .json({ ...body, instance: pathOf(request), ...(requestId && { requestId }) });
}

/** Mounted after every route: the framework would answer other paths with an HTML page. */
export function notFoundFallback(request: Request, response: Response, next: NextFunction): void {
  if (response.headersSent) {
    next();
    return;
  }
  sendProblem(request, response, problem(404, PROBLEM_CODES.notFound));
}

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
      // Not under `code`: the log redacts that name.
      this.logger.error({ err: describeError(error), problem: body.code }, 'Request failed');
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    if (error instanceof ProblemException && error.details.retryAfter !== undefined) {
      response.setHeader('Retry-After', String(error.details.retryAfter));
    }
    sendProblem(request, response, body);
  }
}
