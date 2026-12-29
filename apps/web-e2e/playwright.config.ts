import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';
import { ORIGIN, STORE } from './src/support/origin.js';

const isCi = Boolean(process.env['CI']);
const hasFirefox = isCi || process.env['E2E_FIREFOX'] === 'on';

const mail =
  process.env['E2E_MAIL'] === 'off'
    ? { SMTP_URL: '', MAIL_FROM: '' }
    : { SMTP_URL: 'smtp://localhost:1025', MAIL_FROM: 'shop@localhost' };

const GATEWAY_URL = 'http://localhost:4300';
const online = {
  PAYMENT_PROVIDERS: 'manual,konnect',
  KONNECT_API_KEY: 'key',
  KONNECT_WALLET_ID: 'wallet',
  KONNECT_API_URL: GATEWAY_URL,
};

const DEVELOPMENT_SERVERS = {
  command: 'pnpm exec nx run-many --target=serve --projects=api,web',
  cwd: join(import.meta.dirname, '../..'),
  url: `${ORIGIN}/fr`,
  env: { ...mail, ...online, TRUST_PROXY: '1', WEB_TRUST_PROXY: '1', LOG_LEVEL: 'warn' },
  timeout: 180_000,
  gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 10_000 },
};

export default defineConfig({
  testDir: './src',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  timeout: 60_000,
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: ORIGIN,
    ignoreHTTPSErrors: STORE !== undefined,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(hasFirefox ? [{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }] : []),
    ...(STORE === undefined
      ? []
      : [{ name: 'production', testDir: './production', use: { ...devices['Desktop Chrome'] } }]),
  ],
  webServer: [
    {
      command: 'node src/support/gateway.ts',
      cwd: import.meta.dirname,
      url: GATEWAY_URL,
    },
    ...(STORE === undefined ? [DEVELOPMENT_SERVERS] : []),
  ],
});
