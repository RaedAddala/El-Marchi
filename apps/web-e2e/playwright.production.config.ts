import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../..');
const webUrl = 'http://localhost:4100';
const apiUrl = 'http://localhost:3100';

/** What is deployed: both programs as they were built, without a development server around them. */
export default defineConfig({
  testDir: './production',
  outputDir: './test-results/production',
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: webUrl },
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: join(root, 'apps/api'),
      url: `${apiUrl}/api/v1/health/ready`,
      env: {
        NODE_ENV: 'production',
        API_PORT: '3100',
        PUBLIC_ORIGIN: webUrl,
        TRUST_PROXY: '1',
        SMTP_URL: '',
        MAIL_FROM: '',
        LOG_LEVEL: 'warn',
      },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      command: 'node dist/server/server.mjs',
      cwd: join(root, 'apps/web'),
      url: `${webUrl}/health/live`,
      env: {
        NODE_ENV: 'production',
        WEB_PORT: '4100',
        PUBLIC_ORIGIN: webUrl,
        API_INTERNAL_URL: apiUrl,
      },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
  ],
});
