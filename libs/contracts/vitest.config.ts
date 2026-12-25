import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/libs/contracts',
  test: {
    name: 'contracts',
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    watch: false,
  },
});
