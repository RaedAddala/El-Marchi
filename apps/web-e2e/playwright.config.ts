import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

const isCi = Boolean(process.env['CI']);
/** `E2E_FIREFOX=on` after `playwright install firefox`; always in CI. */
const hasFirefox = isCi || process.env['E2E_FIREFOX'] === 'on';
const webUrl = 'http://localhost:4200';

/**
 * What the store sends goes to Mailpit, which `pnpm db:up` starts. `E2E_MAIL=off` starts a
 * store without mail.
 */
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

export default defineConfig({
  testDir: './src',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: webUrl,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(hasFirefox ? [{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }] : []),
  ],
  // With settings of their own, so `pnpm dev` must not be running. The page answers 503 until
  // the API is there too.
  webServer: [
    {
      command: 'node src/support/gateway.ts',
      cwd: import.meta.dirname,
      url: GATEWAY_URL,
      reuseExistingServer: false,
    },
    {
      command: 'pnpm exec nx run-many --target=serve --projects=api,web',
      cwd: join(import.meta.dirname, '../..'),
      url: `${webUrl}/fr`,
      env: { ...mail, ...online, TRUST_PROXY: '1', WEB_TRUST_PROXY: '1', LOG_LEVEL: 'warn' },
      reuseExistingServer: false,
      timeout: 180_000,
      // Ask Nx to stop, so that it stops the servers it started. The default
      // kills Nx alone and leaves them running.
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
  ],
});
