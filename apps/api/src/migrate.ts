import { runMigrations } from './platform/db/migrate.js';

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
