import { describe, expect, it } from 'vitest';
import { InvalidEnvironmentError, loadConfig } from './config.js';

const valid = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://shop:secret@db.internal:5432/shop',
  STORE_NAME: 'Souk',
  STORE_CURRENCY: 'TND',
  STORE_COUNTRY: 'TN',
  STORE_LOCALES: 'ar,fr',
  STORE_DEFAULT_LOCALE: 'ar',
};

function problemsOf(environment: Record<string, string | undefined>): readonly string[] {
  try {
    loadConfig(environment);
  } catch (error) {
    if (error instanceof InvalidEnvironmentError) return error.problems;
    throw error;
  }
  return [];
}

describe('loadConfig', () => {
  it('reads a minimal environment and fills in the defaults', () => {
    expect(loadConfig(valid)).toEqual({
      env: 'production',
      port: 3000,
      trustProxy: 0,
      logLevel: 'info',
      databaseUrl: valid.DATABASE_URL,
      store: {
        name: 'Souk',
        currency: 'TND',
        country: 'TN',
        locales: ['ar', 'fr'],
        defaultLocale: 'ar',
      },
      mail: undefined,
      paymentProviders: ['manual'],
    });
  });

  it('reads the optional variables', () => {
    const config = loadConfig({
      ...valid,
      API_PORT: '8080',
      TRUST_PROXY: '2',
      LOG_LEVEL: 'debug',
      SMTP_URL: 'smtps://user:pass@mail.example.test:465',
      MAIL_FROM: 'Souk <hello@example.test>',
      PAYMENT_PROVIDERS: ' manual , stripe,manual ',
    });

    expect(config).toMatchObject({
      port: 8080,
      trustProxy: 2,
      logLevel: 'debug',
      mail: {
        smtpUrl: 'smtps://user:pass@mail.example.test:465',
        from: 'Souk <hello@example.test>',
      },
      paymentProviders: ['manual', 'stripe'],
    });
  });

  it('treats an empty variable as not set', () => {
    const config = loadConfig({ ...valid, API_PORT: '', SMTP_URL: '', MAIL_FROM: '  ' });

    expect(config.port).toBe(3000);
    expect(config.mail).toBeUndefined();
  });

  it.each(Object.keys(valid))('requires %s', (name) => {
    expect(problemsOf({ ...valid, [name]: undefined })).toContain(`${name}: is required`);
    expect(problemsOf({ ...valid, [name]: '' })).toContain(`${name}: is required`);
  });

  it('has no default for the mode it runs in', () => {
    expect(problemsOf({ ...valid, NODE_ENV: 'staging' })).toHaveLength(1);
  });

  it.each([
    ['a currency that does not exist', { STORE_CURRENCY: 'XYZ1' }, 'STORE_CURRENCY'],
    ['a currency in lower case', { STORE_CURRENCY: 'tnd' }, 'STORE_CURRENCY'],
    ['a country that is not a two-letter code', { STORE_COUNTRY: 'Tunisia' }, 'STORE_COUNTRY'],
    ['a locale that is not in the registry', { STORE_LOCALES: 'ar,tlh' }, 'STORE_LOCALES'],
    ['no locale at all', { STORE_LOCALES: ' , ' }, 'STORE_LOCALES'],
    [
      'a default locale that is not offered',
      { STORE_DEFAULT_LOCALE: 'en' },
      'STORE_DEFAULT_LOCALE',
    ],
    ['a database URL of another kind', { DATABASE_URL: 'mysql://db/shop' }, 'DATABASE_URL'],
    ['a database URL that names no server', { DATABASE_URL: 'postgres:shop' }, 'DATABASE_URL'],
    [
      'a database URL with nothing after the scheme',
      { DATABASE_URL: 'postgresql://' },
      'DATABASE_URL',
    ],
    ['no payment provider at all', { PAYMENT_PROVIDERS: ' , ' }, 'PAYMENT_PROVIDERS'],
    ['a port that is not a number', { API_PORT: 'http' }, 'API_PORT'],
    ['a negative number of proxies', { TRUST_PROXY: '-1' }, 'TRUST_PROXY'],
    ['an unknown log level', { LOG_LEVEL: 'loud' }, 'LOG_LEVEL'],
    [
      'a provider id that is not an id',
      { PAYMENT_PROVIDERS: 'manual,Pay Pal' },
      'PAYMENT_PROVIDERS',
    ],
    [
      'an SMTP URL that is not one',
      { SMTP_URL: 'mail.example.test', MAIL_FROM: 'a@b.test' },
      'SMTP_URL',
    ],
    ['a mail server without a sender', { SMTP_URL: 'smtp://localhost:1025' }, 'MAIL_FROM'],
    ['a sender without a mail server', { MAIL_FROM: 'a@b.test' }, 'SMTP_URL'],
  ])('refuses %s', (_name, change, variable) => {
    const problems = problemsOf({ ...valid, ...change });

    expect(problems).toHaveLength(1);
    expect(problems[0]?.split(': ')[0]).toBe(variable);
  });

  it('reports every problem at once, without any value', () => {
    let message = '';
    try {
      loadConfig({ ...valid, DATABASE_URL: 'redis://:hunter2@cache', STORE_CURRENCY: 'dinar' });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('DATABASE_URL: ');
    expect(message).toContain('STORE_CURRENCY: ');
    expect(message).toContain('.env.example');
    expect(message).not.toMatch(/hunter2|redis|dinar/);
  });
});
