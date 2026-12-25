import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/libs/i18n',
  test: {
    name: 'i18n',
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    watch: false,
  },
});
