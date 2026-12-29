import type { RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { PUBLIC_ORIGIN } from './settings';

const HEADERS = {
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  ...(PUBLIC_ORIGIN?.startsWith('https:') && {
    'Strict-Transport-Security': 'max-age=31536000',
  }),
};

export const secure: RequestHandler = (_req, res, next) => {
  res.set(HEADERS);
  next();
};

/** What Angular itself writes into a page, before anything from a visitor or a seller. */
const OF_ANGULAR = [
  /<body[^>]*>(?:<!--\w*-->)?<script type="text\/javascript" id="ng-event-dispatch-contract">([^<]*(?:<(?!\/script)[^<]*)*)<\/script>/,
  /<script>(window\.__jsaction_bootstrap\(document\.body,"ng",\[[a-z",]*\],\[[a-z",]*\]\);)<\/script>/,
  /<script>(document\.querySelectorAll\('link\[data-beasties-media\]'\)\.forEach\(function\(l\)\{l\.media=l\.getAttribute\('data-beasties-media'\);l\.removeAttribute\('data-beasties-media'\)\}\))<\/script>/,
];

/** Hashes, not a nonce, which a cached page would repeat. */
export function policyFor(html: string): string {
  const allowed = OF_ANGULAR.map((script) => script.exec(html)?.[1])
    .filter((code) => code !== undefined)
    .map((code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  return [
    "default-src 'self'",
    ["script-src 'self'", ...allowed].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
