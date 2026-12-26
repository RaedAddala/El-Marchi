import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/api',
  test: {
    name: 'api',
    environment: 'node',
    // Unit tests sit next to the code; integration tests drive the real application from test/.
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    // Starts PostgreSQL in a container once for the run; needs a running Docker.
    globalSetup: ['./test/support/global-setup.ts'],
    // Pulling the database image on a first run takes longer than any test.
    hookTimeout: 180_000,
    // Some tests start an application of their own, which takes seconds on a busy machine.
    testTimeout: 60_000,
    watch: false,
  },
});
