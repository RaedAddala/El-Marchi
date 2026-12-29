import { createHash, createHmac, randomBytes } from 'node:crypto';

const TOKEN_BYTES = 32;

export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/** A token is random already, so a fast hash is enough. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Needs the old token, which only a client holds, and the salt, which only the database holds. So
 * parallel requests with the old token get the same new one, and it is stored nowhere.
 */
export function renewToken(token: string, salt: string): string {
  return createHmac('sha256', token).update(salt).digest('base64url');
}
