import { findLocale } from '@el-marchi/i18n';
import * as z from 'zod';

/** A variable that is absent, or present but empty, counts as not set. */
function unsetWhenEmpty(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function required<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess(unsetWhenEmpty, schema);
}

function optional<Schema extends z.ZodType>(schema: Schema) {
  return z.preprocess(unsetWhenEmpty, schema.optional());
}

function withDefault<Schema extends z.ZodType>(schema: Schema, value: z.output<Schema>) {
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
const currencies = new Set(Intl.supportedValuesOf('currency'));
const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

/**
 * One entry per environment variable the API reads, under the variable's own
 * name. A secret never has a default: the API refuses to start without it.
 */
/**
 * True when a connection URL says where the server is: a host after `//`, or
 * the folder of a Unix socket in its `host` parameter. The URL check alone
 * accepts `postgres:shop`, with which the API would start and no query work.
 */
function namesServer(url: string): boolean {
  const { hostname, searchParams } = new URL(url);
  return hostname !== '' || (searchParams.get('host') ?? '') !== '';
}

export const envSchema = z
  .object({
    NODE_ENV: required(z.enum(['development', 'test', 'production'])),
    API_PORT: withDefault(z.coerce.number().int().min(0).max(65_535), 3000),
    TRUST_PROXY: withDefault(z.coerce.number().int().min(0).max(16), 0),
    LOG_LEVEL: withDefault(
      z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
      'info',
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
    STORE_LOCALES: required(
      text
        .transform(list)
        .refine((codes) => codes.length > 0, { error: 'must name at least one locale' })
        .refine((codes) => codes.every((code) => findLocale(code) !== undefined), {
          error: 'names a locale that is not in the registry of libs/i18n',
        }),
    ),
    STORE_DEFAULT_LOCALE: required(text.min(1)),

    SMTP_URL: optional(
      z.url({ protocol: /^smtps?$/, error: 'must be an smtp:// or smtps:// URL' }),
    ),
    MAIL_FROM: optional(text.min(1)),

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
  .superRefine((env, context) => {
    if (env.STORE_LOCALES.length > 0 && !env.STORE_LOCALES.includes(env.STORE_DEFAULT_LOCALE)) {
      context.addIssue({
        code: 'custom',
        path: ['STORE_DEFAULT_LOCALE'],
        message: 'must be one of STORE_LOCALES',
      });
    }
    // Mail is on only when both are set; one without the other is a mistake.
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
  });

export type Env = z.output<typeof envSchema>;

/** Names of every variable the API reads. */
export const ENV_VARIABLES = Object.keys(envSchema.shape) as (keyof Env)[];
