import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/tools/eslint-plugin',
  test: {
    name: 'eslint-plugin',
    environment: 'node',
    include: ['src/**/*.spec.js'],
    watch: false,
  },
});
