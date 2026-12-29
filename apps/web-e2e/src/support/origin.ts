import process from 'node:process';

/** A store that runs already; without it, the development servers. */
export const STORE = process.env['E2E_ORIGIN'];

export const ORIGIN = STORE ?? 'http://localhost:4200';
