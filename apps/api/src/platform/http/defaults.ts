import type { NextFunction, Request, Response } from 'express';
import type { HelmetOptions } from 'helmet';

export const API_PREFIX = 'api';
export const API_DEFAULT_VERSION = '1';

export const JSON_BODY_LIMIT = '100kb';

export const GLOBAL_RATE_LIMIT = { ttl: 60_000, limit: 300 } as const;

export const HELMET_OPTIONS: HelmetOptions = {
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] },
  },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'no-referrer' },
  // Whether subdomains follow is for the owner of the domain to decide, at the proxy.
  strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
};

export function noStoreByDefault(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store');
  next();
}
