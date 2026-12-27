import process from 'node:process';

export const API_ADDRESS = process.env['API_INTERNAL_URL'] ?? 'http://localhost:3000';

export const PUBLIC_ORIGIN = process.env['PUBLIC_ORIGIN'];

export const TRUSTED_PROXIES = Number(process.env['WEB_TRUST_PROXY'] ?? 0);

export const PORT = Number(process.env['WEB_PORT'] ?? 4000);

/** The hosts pages are rendered for. Angular adds those of `NG_ALLOWED_HOSTS`. */
export const HOSTS = PUBLIC_ORIGIN === undefined ? [] : [new URL(PUBLIC_ORIGIN).hostname];
