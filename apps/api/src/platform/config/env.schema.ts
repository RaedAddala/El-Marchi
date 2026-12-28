import { findLocale } from '@el-marchi/i18n';
import * as z from 'zod';

function unsetWhenEmpty(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

export function required<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess(unsetWhenEmpty, schema);
}

export function optional<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess(unsetWhenEmpty, schema.optional());
}

export function withDefault<Schema extends z.ZodType>(schema: Schema, value: z.output<Schema>) {
  return z.preprocess(unsetWhenEmpty, schema.default(value as never));
}

function list(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

const text = z.string().trim();
const webUrl = z.url({ protocol: /^https?$/, error: 'must be an http:// or https:// URL' });
const days = z.coerce.number().positive().max(365);
const currencies = new Set(Intl.supportedValuesOf('currency'));
const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

function isTimeZone(name: string): boolean {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
}

/**
 * The URL check alone accepts `postgres:shop`, with which the API would start and no query
 * work.
 */
function namesServer(url: string): boolean {
  const { hostname, searchParams } = new URL(url);
  return hostname !== '' || (searchParams.get('host') ?? '') !== '';
}

function isLocal(origin: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
}

/** `S3_ENDPOINT` is not among them: without it the address is Amazon's own. */
const S3_REQUIRED = [
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_PUBLIC_URL',
] as const;

/** A secret never has a default: the API refuses to start without it. */
export const envSchema = z
  .object({
    NODE_ENV: required(z.enum(['development', 'test', 'production'])),
    API_PORT: withDefault(z.coerce.number().int().min(0).max(65_535), 3000),
    TRUST_PROXY: withDefault(z.coerce.number().int().min(0).max(16), 0),
    LOG_LEVEL: withDefault(
      z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
      'info',
    ),

    PUBLIC_ORIGIN: required(
      webUrl.refine((url) => new URL(url).origin === url, {
        error:
          'must be an origin alone, such as https://shop.example: no path and no slash at the end',
      }),
    ),

    DATABASE_URL: required(
      z
        .url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// connection URL' })
        .refine(namesServer, {
          error: 'must name the server, as in postgres://user:password@host:5432/database',
        }),
    ),

    STORE_NAME: required(text.min(1).max(100)),
    STORE_CURRENCY: required(
      text.refine((code) => currencies.has(code), {
        error: 'must be an ISO 4217 currency code in capitals, such as EUR',
      }),
    ),
    STORE_COUNTRY: required(
      text.refine((code) => /^[A-Z]{2}$/.test(code) && regionNames.of(code) !== undefined, {
        error: 'must be an ISO 3166-1 two-letter country code in capitals, such as FR',
      }),
    ),
    STORE_TIME_ZONE: required(
      text.refine(isTimeZone, {
        error: 'must be an IANA time zone, such as Europe/Paris',
      }),
    ),
    STORE_LOCALES: required(
      text
        .transform(list)
        .refine((codes) => codes.length > 0, { error: 'must name at least one locale' })
        .refine((codes) => codes.every((code) => findLocale(code) !== undefined), {
          error: 'names a locale that is not in the registry of libs/i18n',
        }),
    ),
    STORE_DEFAULT_LOCALE: required(text.min(1)),
    STORE_TAX_RATE: optional(z.coerce.number().positive().max(100)),
    ORDER_UNPAID_EXPIRY_MINUTES: withDefault(z.coerce.number().int().min(5).max(1440), 30),
    ORDER_KEEP_YEARS: withDefault(z.coerce.number().positive().max(100), 10),

    // Any 32 characters nobody can guess. Keys the hashes of short codes, which
    // could otherwise be found by trying them all.
    APP_SECRET: required(text.min(32, 'must be at least 32 characters long')),

    SMTP_URL: optional(
      z.url({ protocol: /^smtps?$/, error: 'must be an smtp:// or smtps:// URL' }),
    ),
    MAIL_FROM: optional(text.min(1)),

    SESSION_IDLE_DAYS: withDefault(days, 30),
    SESSION_ABSOLUTE_DAYS: withDefault(days, 90),
    SESSION_STAFF_IDLE_HOURS: withDefault(z.coerce.number().positive().max(8760), 12),
    SESSION_STAFF_ABSOLUTE_DAYS: withDefault(days, 7),

    STORAGE_DRIVER: withDefault(z.enum(['local', 's3']), 'local'),
    STORAGE_LOCAL_ROOT: withDefault(text.min(1), 'var/storage'),
    S3_ENDPOINT: optional(webUrl),
    S3_REGION: optional(text.min(1)),
    S3_BUCKET: optional(text.min(1)),
    S3_ACCESS_KEY_ID: optional(text.min(1)),
    S3_SECRET_ACCESS_KEY: optional(text.min(1)),
    S3_PUBLIC_URL: optional(webUrl),

    PAYMENT_PROVIDERS: withDefault(
      text
        .transform(list)
        .refine((ids) => ids.length > 0, { error: 'must name at least one provider' })
        .refine((ids) => ids.every((id) => /^[a-z][a-z0-9_-]*$/.test(id)), {
          error: 'must be a comma-separated list of provider ids',
        }),
      ['manual'],
    ),
  })
  // The session cookie is only safe on an encrypted connection.
  .refine(
    (env) =>
      env.NODE_ENV !== 'production' ||
      env.PUBLIC_ORIGIN.startsWith('https:') ||
      isLocal(env.PUBLIC_ORIGIN),
    { path: ['PUBLIC_ORIGIN'], error: 'must be https in production' },
  )
  .refine((env) => env.SESSION_IDLE_DAYS <= env.SESSION_ABSOLUTE_DAYS, {
    path: ['SESSION_IDLE_DAYS'],
    error: 'must not be longer than SESSION_ABSOLUTE_DAYS',
  })
  .refine((env) => env.SESSION_STAFF_IDLE_HOURS <= env.SESSION_STAFF_ABSOLUTE_DAYS * 24, {
    path: ['SESSION_STAFF_IDLE_HOURS'],
    error: 'must not be longer than SESSION_STAFF_ABSOLUTE_DAYS',
  })
  .superRefine((env, context) => {
    if (env.STORE_LOCALES.length > 0 && !env.STORE_LOCALES.includes(env.STORE_DEFAULT_LOCALE)) {
      context.addIssue({
        code: 'custom',
        path: ['STORE_DEFAULT_LOCALE'],
        message: 'must be one of STORE_LOCALES',
      });
    }
    if (env.SMTP_URL !== undefined && env.MAIL_FROM === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['MAIL_FROM'],
        message: 'is required with SMTP_URL',
      });
    }
    if (env.MAIL_FROM !== undefined && env.SMTP_URL === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'is required with MAIL_FROM',
      });
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const name of S3_REQUIRED) {
        if (env[name] !== undefined) continue;
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'is required with STORAGE_DRIVER=s3',
        });
      }
    }
  });

export type Env = z.output<typeof envSchema>;

export const ENV_VARIABLES = Object.keys(envSchema.shape) as (keyof Env)[];
