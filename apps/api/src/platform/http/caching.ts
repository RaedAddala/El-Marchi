import type { Response } from 'express';
import { createHash } from 'node:crypto';
import { describeRoute, type CachePolicy } from './contract.js';

export function PublicCache(policy: CachePolicy): MethodDecorator {
  return describeRoute({ cache: policy });
}

/** Express compares the tag with `If-None-Match` and answers 304 by itself. */
export function applyPublicCache(
  response: Response,
  policy: CachePolicy,
  varies: readonly string[],
  body: unknown,
): void {
  const tag = createHash('sha256').update(JSON.stringify(body)).digest('base64url');
  const { maxAge, staleFor } = policy;
  const stale = staleFor === undefined ? '' : `, stale-while-revalidate=${staleFor}`;
  response.setHeader('Cache-Control', `public, max-age=${maxAge}${stale}`);
  response.setHeader('ETag', `"${tag}"`);
  if (varies.length > 0) response.vary(varies.join(', '));
}
