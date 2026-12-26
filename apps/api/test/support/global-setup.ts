import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { readFileSync } from 'node:fs';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/platform/db/migrate.js';
import { databaseUrl, runSql, TEMPLATE_DATABASE } from './postgres.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Connection URL of the test server's maintenance database. */
    postgresUrl: string;
  }
}

/** Reads one value from the compose file, so tests run on exactly the database development uses. */
function fromCompose(pattern: RegExp, what: string): string {
  const compose = readFileSync(new URL('../../../../infra/compose.yaml', import.meta.url), 'utf8');
  const value = pattern.exec(compose)?.[1]?.trim();
  if (!value) throw new Error(`infra/compose.yaml no longer states ${what}`);
  return value;
}

/**
 * Starts one PostgreSQL server for the whole test run and prepares a migrated
 * template database in it. Each test file then clones the template, which
 * takes milliseconds and gives the file a database nobody else touches.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const image = fromCompose(/^[ \t]*image:[ \t]*(postgres:\S+)[ \t]*$/m, 'the postgres image');
  const initdbArgs = fromCompose(
    /^[ \t]*POSTGRES_INITDB_ARGS:[ \t]*(\S.*)$/m,
    'POSTGRES_INITDB_ARGS',
  );

  const container = await new PostgreSqlContainer(image)
    .withEnvironment({ POSTGRES_INITDB_ARGS: initdbArgs })
    // The data is thrown away with the container, so it lives in memory and is never synced.
    .withTmpFs({ '/var/lib/postgresql': 'rw' })
    .withCommand(['postgres', '-c', 'fsync=off', '-c', 'synchronous_commit=off'])
    .start();

  const postgresUrl = container.getConnectionUri();
  await runSql(postgresUrl, `create database ${TEMPLATE_DATABASE}`);
  await runMigrations(databaseUrl(postgresUrl, TEMPLATE_DATABASE));

  project.provide('postgresUrl', postgresUrl);
  return async () => {
    await container.stop();
  };
}
