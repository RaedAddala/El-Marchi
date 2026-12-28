import { Inject } from '@nestjs/common';
import { resolve } from 'node:path';
import * as z from 'zod';
import { envSchema, type Env } from './env.schema.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const CONFIG = Symbol('CONFIG');

export const InjectConfig = (): ParameterDecorator => Inject(CONFIG);

export class InvalidEnvironmentError extends Error {
  override readonly name = 'InvalidEnvironmentError';

  constructor(readonly problems: readonly string[]) {
    super(
      [
        'The environment is not valid:',
        ...problems.map((problem) => `  - ${problem}`),
        'Every variable is described in .env.example.',
      ].join('\n'),
    );
  }
}

type Environment = Readonly<Record<string, string | undefined>>;

export function readEnvironment<Schema extends z.ZodType>(
  schema: Schema,
  environment: Environment,
): z.output<Schema> {
  const parsed = schema.safeParse(environment);
  if (!parsed.success) throw new InvalidEnvironmentError(describe(parsed.error, environment));
  return parsed.data;
}

export function loadConfig(environment: Environment) {
  const env = readEnvironment(envSchema, environment);
  return {
    env: env.NODE_ENV,
    port: env.API_PORT,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
    publicOrigin: env.PUBLIC_ORIGIN,
    databaseUrl: env.DATABASE_URL,
    store: {
      name: env.STORE_NAME,
      currency: env.STORE_CURRENCY,
      country: env.STORE_COUNTRY,
      timeZone: env.STORE_TIME_ZONE,
      locales: env.STORE_LOCALES,
      defaultLocale: env.STORE_DEFAULT_LOCALE,
      taxRate: env.STORE_TAX_RATE,
    },
    appSecret: env.APP_SECRET,
    mail:
      env.SMTP_URL !== undefined && env.MAIL_FROM !== undefined
        ? { smtpUrl: env.SMTP_URL, from: env.MAIL_FROM }
        : undefined,
    orderUnpaidMinutes: env.ORDER_UNPAID_EXPIRY_MINUTES,
    orderKeepYears: env.ORDER_KEEP_YEARS,
    paymentProviders: env.PAYMENT_PROVIDERS,
    storage: storageConfig(env),
    sessions: {
      customers: {
        idle: env.SESSION_IDLE_DAYS * DAY_MS,
        absolute: env.SESSION_ABSOLUTE_DAYS * DAY_MS,
      },
      staff: {
        idle: env.SESSION_STAFF_IDLE_HOURS * HOUR_MS,
        absolute: env.SESSION_STAFF_ABSOLUTE_DAYS * DAY_MS,
      },
    },
  };
}

export type Config = Readonly<ReturnType<typeof loadConfig>>;
export type SessionLifetime = Config['sessions']['staff'];
export type StorageConfig = Config['storage'];

function storageConfig(env: Env) {
  if (env.STORAGE_DRIVER === 'local') {
    return { driver: 'local' as const, root: resolve(env.STORAGE_LOCAL_ROOT) };
  }
  const publicUrl = present(env.S3_PUBLIC_URL, 'S3_PUBLIC_URL');
  return {
    driver: 's3' as const,
    endpoint: env.S3_ENDPOINT,
    region: present(env.S3_REGION, 'S3_REGION'),
    bucket: present(env.S3_BUCKET, 'S3_BUCKET'),
    accessKeyId: present(env.S3_ACCESS_KEY_ID, 'S3_ACCESS_KEY_ID'),
    secretAccessKey: present(env.S3_SECRET_ACCESS_KEY, 'S3_SECRET_ACCESS_KEY'),
    publicUrl: publicUrl.endsWith('/') ? publicUrl.slice(0, -1) : publicUrl,
  };
}

/** The schema has already refused an environment without it; this tells the compiler so. */
function present(value: string | undefined, name: string): string {
  if (value === undefined) throw new InvalidEnvironmentError([`${name}: is required`]);
  return value;
}

function describe(error: z.ZodError, environment: Environment): string[] {
  return error.issues.map((issue) => {
    const name = String(issue.path[0] ?? 'environment');
    const value = environment[name];
    const missing = value === undefined || value.trim() === '';
    return `${name}: ${missing && issue.code !== 'custom' ? 'is required' : issue.message}`;
  });
}
