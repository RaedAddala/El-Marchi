import type { NextFunction, Request, Response } from 'express';
import type { HelmetOptions } from 'helmet';

/** Every route of the API is under this prefix, then under its version: `/api/v1/...`. */
export const API_PREFIX = 'api';

/** The version of a route that names none. A route gets another with `@Version('2')`. */
export const API_DEFAULT_VERSION = '1';

/** Largest JSON body the API reads. Uploads get their own limit on their own routes. */
export const JSON_BODY_LIMIT = '100kb';

/** Requests one client address may make, across all routes. A route may set a tighter limit. */
export const GLOBAL_RATE_LIMIT = { ttl: 60_000, limit: 300 } as const;

/**
 * Security headers for an API that answers with JSON only: nothing it sends
 * may load a resource, be framed, or be read by another origin.
 */
export const HELMET_OPTIONS: HelmetOptions = {
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] },
  },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'no-referrer' },
  // For this host only. Whether the rule also covers subdomains is for whoever
  // owns the domain to decide, at the proxy in front of the store.
  strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
};

/**
 * No response is cached unless its handler says so with its own
 * `Cache-Control`. A response that depends on who is asking can therefore
 * never be stored by a browser or a proxy by accident.
 */
export function noStoreByDefault(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store');
  next();
}
