import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { readFileSync } from 'node:fs';
import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/platform/db/migrate.js';
import { databaseUrl, runSql, TEMPLATE_DATABASE } from './postgres.js';

declare module 'vitest' {
  export interface ProvidedContext {
    postgresUrl: string;
    smtpUrl: string;
    mailpitUrl: string;
  }
}

function fromCompose(pattern: RegExp, what: string): string {
  const compose = readFileSync(new URL('../../../../infra/compose.yaml', import.meta.url), 'utf8');
  const value = pattern.exec(compose)?.[1]?.trim();
  if (!value) throw new Error(`infra/compose.yaml no longer states ${what}`);
  return value;
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const image = fromCompose(/^[ \t]*image:[ \t]*(postgres:\S+)[ \t]*$/m, 'the postgres image');
  const initdbArgs = fromCompose(
    /^[ \t]*POSTGRES_INITDB_ARGS:[ \t]*(\S.*)$/m,
    'POSTGRES_INITDB_ARGS',
  );

  const mailpitImage = fromCompose(
    /^[ \t]*image:[ \t]*(axllent\/mailpit:\S+)[ \t]*$/m,
    'the mailpit image',
  );
  const catching = new GenericContainer(mailpitImage)
    .withExposedPorts(1025, 8025)
    .withWaitStrategy(Wait.forHttp('/readyz', 8025))
    .start();

  const container = await new PostgreSqlContainer(image)
    .withEnvironment({ POSTGRES_INITDB_ARGS: initdbArgs })
    // In memory and never synced: the data is thrown away with the container.
    .withTmpFs({ '/var/lib/postgresql': 'rw' })
    .withCommand([
      ...['postgres', '-c', 'fsync=off', '-c', 'synchronous_commit=off'],
      // Each test file starts an API of its own, with its own connections.
      ...['-c', 'max_connections=300'],
    ])
    .start();

  const postgresUrl = container.getConnectionUri();
  await runSql(postgresUrl, `create database ${TEMPLATE_DATABASE}`);
  await runMigrations(databaseUrl(postgresUrl, TEMPLATE_DATABASE));

  const mailpit = await catching;
  const at = (port: number) => `${mailpit.getHost()}:${mailpit.getMappedPort(port)}`;
  project.provide('postgresUrl', postgresUrl);
  project.provide('smtpUrl', `smtp://${at(1025)}`);
  project.provide('mailpitUrl', `http://${at(8025)}`);
  return async () => {
    await Promise.all([container.stop(), mailpit.stop()]);
  };
}
