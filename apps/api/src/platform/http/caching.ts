import type { Response } from 'express';
import { createHash } from 'node:crypto';
import { describeRoute, type CachePolicy } from './contract.js';

/**
 * Lets browsers and proxies keep the answer of a read for `maxAge` seconds,
 * and check afterwards whether it changed without downloading it again. For a
 * route whose answer is the same for everyone: never one that depends on who
 * is signed in.
 *
 * Without this decorator a response is `no-store` and has no `ETag`. With it,
 * the response carries `Cache-Control: public`, an `ETag` computed from the
 * body, and a `Vary` naming the request headers the route declared it depends
 * on (a route that takes `@RequestLocale()` varies on the language). A request
 * that sends the same tag back in `If-None-Match` is answered 304 with no body.
 */
export function PublicCache(policy: CachePolicy): MethodDecorator {
  return describeRoute({ cache: policy });
}

/** A strong validator: two bodies share a tag only if they are the same bytes. */
function entityTag(body: unknown): string {
  return `"${createHash('sha256').update(JSON.stringify(body)).digest('base64url')}"`;
}

/**
 * Sets the caching headers of a successful answer. Express compares the tag
 * with `If-None-Match` when the body is sent, and answers 304 by itself.
 */
export function applyPublicCache(
  response: Response,
  policy: CachePolicy,
  varies: readonly string[],
  body: unknown,
): void {
  response.setHeader('Cache-Control', `public, max-age=${policy.maxAge}`);
  response.setHeader('ETag', entityTag(body));
  if (varies.length > 0) response.vary(varies.join(', '));
}
