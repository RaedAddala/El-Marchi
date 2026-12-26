import { runMigrations } from './platform/db/migrate.js';

// Applies the pending database migrations, then exits. Run it before starting
// a new version of the API: `pnpm db:migrate`, or `node dist/migrate.js`.
const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) {
  // eslint-disable-next-line no-console -- a command-line program: this is its output
  console.error('DATABASE_URL is required to run the migrations.');
  process.exit(1);
}

try {
  await runMigrations(databaseUrl);
  // eslint-disable-next-line no-console -- a command-line program: this is its output
  console.info('The database is up to date.');
} catch (error) {
  // eslint-disable-next-line no-console -- a command-line program: this is its output
  console.error('The migrations failed:', error);
  process.exit(1);
}
