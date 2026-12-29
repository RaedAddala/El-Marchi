import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/api',
  test: {
    name: 'api',
    include: ['test/**/*.spec.ts'],
    globalSetup: ['./test/support/global-setup.ts'],
    hookTimeout: 180_000,
    testTimeout: 60_000,
    expect: { poll: { timeout: 10_000 } },
    watch: false,
  },
});
