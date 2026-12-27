import type { Request } from 'express';
import { pinoHttp, type HttpLogger, type Options } from 'pino-http';
import type { Config } from '../config/config.js';
import { requestIdOf } from '../http/request-id.js';

const SENSITIVE_FIELDS = [
  'password',
  'newPassword',
  'currentPassword',
  'passwordHash',
  'token',
  'tokenHash',
  'code',
  'secret',
  'databaseUrl',
  'smtpUrl',
  'connectionString',
  'accessKeyId',
  'secretAccessKey',
  'authorization',
  'cookie',
  'set-cookie',
  'email',
  'phone',
  'address',
  'birthDate',
  'ip',
] as const;

/** A field as a redaction path names it: one with a dash in its name is written in brackets. */
const asPathSegment = (field: string): string => (field.includes('-') ? `["${field}"]` : field);

const REDACTED_PATHS = ['', '*.', '*.*.', '*.*.*.'].flatMap((prefix) =>
  SENSITIVE_FIELDS.map((field) => prefix + asPathSegment(field)),
);

export const REDACTED = '[redacted]';

function loggerOptions(config: Config): Options {
  return {
    level: config.logLevel,
    redact: { paths: REDACTED_PATHS, censor: REDACTED },
    genReqId: (request) => requestIdOf(request as Request) ?? 'unknown',
    serializers: {
      req: (request: { id: unknown; method: string; url: string }) => ({
        id: request.id,
        method: request.method,
        // The query string is left out: it can carry search text and tokens.
        path: request.url.split('?', 1)[0],
      }),
      res: (response: { statusCode: number }) => ({ status: response.statusCode }),
    },
    customLogLevel: (_request, response, error) => {
      if (error || response.statusCode >= 500) return 'error';
      return response.statusCode >= 400 ? 'warn' : 'info';
    },
    // Health probes arrive every few seconds and say nothing when they succeed.
    autoLogging: {
      ignore: (request) => request.url === '/api/v1/health' && request.method === 'GET',
    },
    ...(config.env === 'development' && {
      transport: { target: 'pino-pretty', options: { singleLine: true } },
    }),
  };
}

export const HTTP_LOGGER = Symbol('HTTP_LOGGER');

/**
 * Mounted in front of everything else, so a request that fails before it reaches a route is
 * logged too.
 */
export function createHttpLogger(config: Config): HttpLogger {
  return pinoHttp(loggerOptions(config));
}
