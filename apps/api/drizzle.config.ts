import { defineConfig } from 'drizzle-kit';

const url = process.env['DATABASE_URL'];

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/**/*.schema.ts',
  out: './drizzle',
  // Only `drizzle-kit studio` connects; generating and checking migrations need no database.
  ...(url ? { dbCredentials: { url } } : {}),
});
