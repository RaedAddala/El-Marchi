import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';

const isCi = Boolean(process.env['CI']);
const webUrl = 'http://localhost:4200';

export default defineConfig({
  testDir: './src',
  outputDir: './test-results',
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: webUrl,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Starts the API and the web app unless `pnpm dev` already runs them. The
  // readiness URL goes through the web server to the API, so it answers only
  // once both are up.
  webServer: {
    command: 'pnpm exec nx run-many --target=serve --projects=api,web',
    cwd: join(import.meta.dirname, '../..'),
    url: `${webUrl}/api/v1/health`,
    reuseExistingServer: !isCi,
    timeout: 180_000,
    // Ask Nx to stop, so that it stops the servers it started. The default
    // kills Nx alone and leaves them running.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
