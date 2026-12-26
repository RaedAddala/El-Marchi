import { defineConfig } from 'drizzle-kit';

const url = process.env['DATABASE_URL'];

export default defineConfig({
  dialect: 'postgresql',
  // Every module keeps its tables in its own `*.schema.ts`; there is no barrel to maintain.
  schema: './src/**/*.schema.ts',
  out: './drizzle',
  // Only `drizzle-kit studio` connects; generating and checking migrations need no database.
  ...(url ? { dbCredentials: { url } } : {}),
});
