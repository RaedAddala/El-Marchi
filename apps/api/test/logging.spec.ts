import { Controller, Get } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { REDACTED } from '../src/platform/observability/logging.js';
import { Public } from '../src/platform/auth/access.js';
import { startTestApp, type TestApp } from './support/app.js';

const CARELESS = {
  password: 'hunter2',
  user: { id: 'u-1', email: 'amal@example.test', phone: '+216 20 000 000' },
  request: { headers: { authorization: 'Bearer hunter2', cookie: 'session=hunter2' } },
  result: { session: { token: 'hunter2' }, 'set-cookie': ['session=hunter2'] },
  config: {
    databaseUrl: 'postgres://shop:hunter2@db.internal/shop',
    mail: { smtpUrl: 'smtps://shop:hunter2@mail.internal' },
    storage: { bucket: 'shop', accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'hunter2' },
  },
};

@Controller('careless')
class CarelessController {
  constructor(private readonly logger: PinoLogger) {}

  @Get()
  @Public()
  log(): void {
    this.logger.info(CARELESS, 'Too much');
  }
}

describe('the log', () => {
  let api: TestApp;
  const lines: string[] = [];

  beforeAll(async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
      lines.push(String(text));
      return true;
    });
    api = await startTestApp({ controllers: [CarelessController], env: { LOG_LEVEL: 'info' } });
  });

  afterAll(async () => {
    await api.close();
    vi.restoreAllMocks();
  });

  it('says nothing of who asked, or of what they sent', async () => {
    await api.http
      .post('/api/v1/auth/login?q=amal%40example.test')
      .set('Cookie', 'session=hunter2')
      .send({ email: 'amal@example.test', password: 'hunter2' })
      .expect(401);
    await vi.waitFor(() => {
      expect(lines.join('')).toContain('/api/v1/auth/login');
    });

    const entry = lines.find((line) => line.includes('/api/v1/auth/login')) ?? '{}';
    expect(JSON.parse(entry)).toMatchObject({
      req: { method: 'POST', path: '/api/v1/auth/login' },
      res: { status: 401 },
    });
    expect(lines.join('')).not.toMatch(/amal|hunter2|cookie|127\.0\.0\.1/i);
  });

  it('keeps secrets and personal data out of whatever is logged', async () => {
    await api.http.get('/api/v1/careless').expect(200);

    const entry = lines.find((line) => line.includes('Too much')) ?? '{}';
    expect(JSON.parse(entry)).toMatchObject({
      user: { id: 'u-1', email: REDACTED },
      config: { storage: { bucket: 'shop' } },
    });
    expect(entry).not.toMatch(/hunter2|amal|216|internal|AKIAEXAMPLE/);
  });
});
