import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/api',
  test: {
    name: 'api',
    environment: 'node',
    // Unit tests sit next to the code; integration tests drive the real application from test/.
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    watch: false,
  },
});
