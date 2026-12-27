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

/**
 * What Angular writes into a page. Its listener and the start of it come first in the body, before
 * anything a visitor or a seller has written, and the switch of the style sheet is always the same.
 */
const OF_ANGULAR = [
  /<body[^>]*>(?:<!--\w*-->)?<script type="text\/javascript" id="ng-event-dispatch-contract">([^<]*(?:<(?!\/script)[^<]*)*)<\/script>/,
  /<script>(window\.__jsaction_bootstrap\(document\.body,"ng",\[[a-z",]*\],\[[a-z",]*\]\);)<\/script>/,
  /<script>(document\.querySelectorAll\('link\[data-beasties-media\]'\)\.forEach\(function\(l\)\{l\.media=l\.getAttribute\('data-beasties-media'\);l\.removeAttribute\('data-beasties-media'\)\}\))<\/script>/,
];

/**
 * What a page may load and run. The scripts in it are allowed by their content and not by a
 * one-time number, which a page kept by a cache would repeat.
 */
export function policyFor(html: string): string {
  const allowed = OF_ANGULAR.map((script) => script.exec(html)?.[1])
    .filter((code) => code !== undefined)
    .map((code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  return [
    "default-src 'self'",
    ["script-src 'self'", ...allowed].join(' '),
    "style-src 'self' 'unsafe-inline'",
    // The pictures may be in a file storage with an address of its own.
    "img-src 'self' data: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
