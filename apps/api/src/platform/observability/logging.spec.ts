import { pino, type LoggerOptions } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import { loggerOptions, REDACTED } from './logging.js';

const config = loadConfig({
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://shop:secret@db.internal:5432/shop',
  STORE_NAME: 'Souk',
  STORE_CURRENCY: 'TND',
  STORE_COUNTRY: 'TN',
  STORE_LOCALES: 'ar',
  STORE_DEFAULT_LOCALE: 'ar',
});

/** Logs with the application's options and returns what was written. */
function written(log: (logger: pino.Logger) => void): Record<string, unknown> {
  const lines: string[] = [];
  const options = loggerOptions(config) as LoggerOptions;
  log(pino(options, { write: (line: string) => lines.push(line) }));
  return JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
}

describe('logging', () => {
  it('writes one JSON object per entry in production', () => {
    const entry = written((logger) => {
      logger.info({ orderId: 'o-1' }, 'Order placed');
    });

    expect(entry).toMatchObject({ level: 30, msg: 'Order placed', orderId: 'o-1' });
  });

  it('never writes secrets or personal data, at any depth it is likely to be logged', () => {
    const entry = written((logger) => {
      logger.info({
        password: 'hunter2',
        user: { id: 'u-1', email: 'amal@example.test', phone: '+216 20 000 000' },
        request: { headers: { authorization: 'Bearer abc', cookie: 'session=abc', accept: '*/*' } },
        result: { session: { token: 'abc', tokenHash: 'def' }, 'set-cookie': ['session=abc'] },
      });
    });

    expect(entry).toMatchObject({
      password: REDACTED,
      user: { id: 'u-1', email: REDACTED, phone: REDACTED },
      request: { headers: { authorization: REDACTED, cookie: REDACTED, accept: '*/*' } },
      result: { session: { token: REDACTED, tokenHash: REDACTED }, 'set-cookie': REDACTED },
    });
    expect(JSON.stringify(entry)).not.toMatch(/hunter2|amal|216|abc|def/);
  });

  it('never writes where the database or the mail server is, with the password that address holds', () => {
    const entry = written((logger) => {
      logger.info({
        config: { databaseUrl: 'postgres://shop:secret@db.internal/shop', mail: { smtpUrl: 'x' } },
        pool: { options: { connectionString: 'postgres://shop:secret@db.internal/shop' } },
      });
    });

    expect(JSON.stringify(entry)).not.toMatch(/secret|db\.internal/);
  });

  it('keeps the problem code of a request that failed, which is what a reader looks for', () => {
    // As the problem filter logs it. Under `code` it would be redacted like a one-time code.
    const entry = written((logger) => {
      logger.error({ err: { type: 'Error', message: 'boom' }, problem: 'internal_error' });
    });

    expect(entry).toMatchObject({ problem: 'internal_error' });
  });

  it('logs a request as its id, method and path, without query string or headers', () => {
    const entry = written((logger) => {
      logger.info({
        req: {
          id: 'req-1',
          method: 'GET',
          url: '/api/v1/products?q=amal%40example.test&token=abc',
          headers: { cookie: 'session=abc' },
          remoteAddress: '203.0.113.7',
        },
      });
    });

    expect(entry['req']).toEqual({ id: 'req-1', method: 'GET', path: '/api/v1/products' });
  });

  it('logs a response as its status alone', () => {
    const entry = written((logger) => {
      logger.info({ res: { statusCode: 201, headers: { 'set-cookie': ['session=abc'] } } });
    });

    expect(entry['res']).toEqual({ status: 201 });
  });
});
