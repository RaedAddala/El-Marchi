import type { Role } from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { credentials, userRoles, users } from '../../src/modules/identity/identity.schema.js';
import { SessionsService } from '../../src/modules/identity/index.js';
import { Passwords } from '../../src/modules/identity/auth/passwords.js';
import { Db } from '../../src/platform/db/db.js';
import type { TestApp } from './app.js';
import { runSql } from './postgres.js';

export const PASSWORD = 'a lamp made of brass';

let passwordHash: Promise<string> | undefined;

export interface Person {
  readonly id: string;
  readonly email: string;
  readonly roles: readonly Role[];
  readonly address: string;
}

let people = 0;

export function newAddress(): string {
  people += 1;
  return `198.51.${Math.floor(people / 250)}.${(people % 250) + 1}`;
}

export async function addPerson(api: TestApp, ...roles: Role[]): Promise<Person> {
  const { tx } = api.app.get(Db);
  const email = `${randomUUID()}@example.test`;
  const held: Role[] = roles.length > 0 ? roles : ['customer'];
  const [row] = await tx
    .insert(users)
    .values({ email, name: `A ${held.join(' and ')}`, locale: 'fr' })
    .returning({ id: users.id });
  if (!row) throw new Error('The person was not added.');
  passwordHash ??= new Passwords().hash(PASSWORD);
  await tx.insert(credentials).values({ userId: row.id, passwordHash: await passwordHash });
  await tx.insert(userRoles).values(held.map((role) => ({ userId: row.id, role })));
  return { id: row.id, email, roles: held, address: newAddress() };
}

export async function confirmEmail(api: TestApp, { id }: Pick<Person, 'id'>): Promise<void> {
  await runSql(api.database.url, `update users set email_verified_at = now() where id = '${id}'`);
}

export async function sessionOf(api: TestApp, person: Person): Promise<string> {
  const { token } = await api.app
    .get(SessionsService, { strict: false })
    .start(person, { address: person.address, userAgent: 'Test browser' });
  return token;
}

export function holding(api: TestApp, token: string, address = newAddress()): TestAgent {
  return api.browser().set('Cookie', `session=${token}`).set('X-Forwarded-For', address);
}

export async function signedIn(api: TestApp, person: Person): Promise<TestAgent> {
  return holding(api, await sessionOf(api, person), person.address);
}

export function sessionCookieOf(
  response: Response,
): { name: string; value: string; attributes: string[] } | undefined {
  const cookies = (response.headers as Record<string, unknown>)['set-cookie'];
  if (!Array.isArray(cookies)) return undefined;
  const [first = '', ...attributes] = String(cookies.at(-1)).split('; ');
  const [name = '', value = ''] = first.split('=');
  return { name, value, attributes };
}
