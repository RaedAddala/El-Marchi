import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENV_VARIABLES } from '../src/platform/config/env.schema.js';

/** Set by the way the API is started, never in `.env`. */
const SET_BY_THE_LAUNCHER = ['NODE_ENV'];

const READ_ELSEWHERE = [
  'SEED_ADMIN_EMAIL',
  'SEED_ADMIN_PASSWORD',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_DB',
  'POSTGRES_PORT',
  'API_INTERNAL_URL',
  'WEB_PORT',
  'WEB_TRUST_PROXY',
  'NG_ALLOWED_HOSTS',
  // By the payment providers, each its own.
  'BANK_TRANSFER_DETAILS',
  'BANK_TRANSFER_DAYS',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'KONNECT_API_KEY',
  'KONNECT_WALLET_ID',
  'KONNECT_API_URL',
];

const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8');
const listed = [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]);

describe('.env.example', () => {
  it('lists every variable the API reads', () => {
    const expected = ENV_VARIABLES.filter((name) => !SET_BY_THE_LAUNCHER.includes(name));

    expect(listed).toEqual(expect.arrayContaining(expected));
  });

  it('lists nothing that nothing reads', () => {
    const known: string[] = [...ENV_VARIABLES, ...READ_ELSEWHERE];

    expect(listed.filter((name) => !known.includes(String(name)))).toEqual([]);
  });

  it('lists each variable once', () => {
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('holds no secret', () => {
    expect(example).toMatch(/^POSTGRES_PASSWORD=$/m);
    expect(example).toMatch(/^APP_SECRET=$/m);
    expect(example).toMatch(/^SMTP_URL=$/m);
    expect(example).toMatch(/^SEED_ADMIN_PASSWORD=$/m);
    expect(example).toMatch(/^S3_ACCESS_KEY_ID=$/m);
    expect(example).toMatch(/^S3_SECRET_ACCESS_KEY=$/m);
  });
});
