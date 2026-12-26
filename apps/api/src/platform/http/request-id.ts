import { REQUEST_ID_HEADER } from '@el-marchi/contracts';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

/**
 * An id the request arrives with is kept when it looks like one, whoever sent
 * it (a proxy in front of the API, or the client itself); anything else is
 * replaced. A client can therefore choose the id its own log lines carry.
 */
const ACCEPTABLE_ID = /^[\w.-]{8,64}$/;

/**
 * Gives every request an id before anything else runs, and returns it in the
 * response. The same id is on each log line of the request and in a problem body.
 */
export function assignRequestId(request: Request, response: Response, next: NextFunction): void {
  const given = request.get(REQUEST_ID_HEADER);
  const id = given !== undefined && ACCEPTABLE_ID.test(given) ? given : randomUUID();
  request.id = id;
  response.setHeader(REQUEST_ID_HEADER, id);
  next();
}

/** The id {@link assignRequestId} gave the request. */
export function requestIdOf(request: Request): string | undefined {
  return typeof request.id === 'string' ? request.id : undefined;
}
