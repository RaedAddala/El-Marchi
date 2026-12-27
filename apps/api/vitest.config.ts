import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/api',
  test: {
    name: 'api',
    environment: 'node',
    include: ['test/**/*.spec.ts'],
    globalSetup: ['./test/support/global-setup.ts'],
    // Pulling the database image on a first run takes longer than any test.
    hookTimeout: 180_000,
    // Some tests start an application of their own, which takes seconds on a busy machine.
    testTimeout: 60_000,
    expect: { poll: { timeout: 10_000 } },
    watch: false,
  },
});
