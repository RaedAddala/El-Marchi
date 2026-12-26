// Writes the description of the API to `openapi.json`, from what the routes of
// the built application declare. With `--check` it writes nothing and fails
// when the file is out of date.
//
// The application is only inspected, never started (the framework's preview
// mode), so no environment and no database are needed.
import { NestFactory } from '@nestjs/core';
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../openapi.json', import.meta.url);

/** Loads a module of the built application, typed as its source. */
const built = (path: string): Promise<unknown> =>
  import(new URL(`../dist/${path}`, import.meta.url).href);

const { AppModule } = (await built('app.module.js')) as typeof import('../src/app.module.js');
const { describeApi, ApiDescriptionError } = (await built(
  'platform/http/api-description.js',
)) as typeof import('../src/platform/http/api-description.js');

// The options type is a class, but the framework documents passing a plain object.
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
const app = await NestFactory.create(AppModule, { preview: true, logger: false });
let description: string;
try {
  description = `${JSON.stringify(describeApi(app), null, 2)}\n`;
} catch (error) {
  if (!(error instanceof ApiDescriptionError)) throw error;
  console.error(error.message);
  process.exit(1);
} finally {
  await app.close();
}

if (!process.argv.includes('--check')) {
  writeFileSync(file, description);
  console.info('Wrote apps/api/openapi.json.');
  process.exit(0);
}

let committed: string | undefined;
try {
  committed = readFileSync(file, 'utf8');
} catch {
  committed = undefined;
}

if (committed === description) {
  console.info('apps/api/openapi.json matches the routes.');
  process.exit(0);
}

console.error(
  [
    'apps/api/openapi.json is not what the routes declare.',
    'Run `pnpm openapi:generate`, read the difference, and commit the file with your change.',
  ].join('\n'),
);
process.exit(1);
