import { AUTH_EVENT_TYPES, ROLES, type Role } from '@el-marchi/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, moment, now } from '../../platform/db/columns.js';

export const users = snakeCase.table(
  'users',
  {
    id: id(),
    email: text().notNull().unique(),
    name: text().notNull(),
    phone: text(),
    birthDate: date({ mode: 'string' }),
    locale: text().notNull(),
    emailVerifiedAt: moment(),
    twoFactorEnabled: boolean().notNull().default(false),
    status: text({ enum: ['active', 'disabled'] })
      .notNull()
      .default('active'),
    createdAt: now(),
  },
  (table) => [
    check('users_email_lower_case', sql`${table.email} = lower(${table.email})`),
    check('users_status_known', sql`${table.status} in ('active', 'disabled')`),
  ],
);

/** Apart from `users`, so that no query for a person can return it. */
export const credentials = snakeCase.table('credentials', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  passwordHash: text().notNull(),
  updatedAt: now(),
});

export const userRoles = snakeCase.table(
  'user_roles',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: ROLES }).$type<Role>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    index('user_roles_role').on(table.role),
  ],
);

export const sessions = snakeCase.table(
  'sessions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    previousTokenHash: text().unique(),
    /** The current token was derived with it; see `renewToken`. */
    renewalSalt: text(),
    rotatedAt: moment().notNull(),
    /** When the client first presented the current token. */
    receivedAt: moment(),
    reauthAt: moment().notNull(),
    lastSeenAt: moment().notNull(),
    idleExpiresAt: moment().notNull(),
    absoluteExpiresAt: moment().notNull(),
    ip: text(),
    userAgent: text(),
    createdAt: moment().notNull(),
  },
  (table) => [index('sessions_user_id').on(table.userId)],
);

const EMAIL_TOKEN_PURPOSES = ['verify_email', 'change_email', 'reset_password'] as const;

export const emailTokens = snakeCase.table(
  'email_tokens',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text({ enum: EMAIL_TOKEN_PURPOSES }).notNull(),
    email: text().notNull(),
    tokenHash: text().notNull().unique(),
    expiresAt: moment().notNull(),
  },
  (table) => [index('email_tokens_user_id').on(table.userId)],
);

export const twoFactorChallenges = snakeCase.table(
  'two_factor_challenges',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    codeHash: text(),
    attempts: integer().notNull().default(0),
    codesSent: integer().notNull().default(1),
    lastSentAt: moment().notNull(),
    expiresAt: moment().notNull(),
  },
  (table) => [index('two_factor_challenges_user_id').on(table.userId)],
);

export const authEvents = snakeCase.table(
  'auth_events',
  {
    id: id(),
    type: text({ enum: AUTH_EVENT_TYPES }).notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    ip: text(),
    userAgent: text(),
    createdAt: now(),
  },
  (table) => [
    index('auth_events_user_id').on(table.userId, table.createdAt),
    index('auth_events_actor_id').on(table.actorId),
    index('auth_events_created_at').on(table.createdAt),
  ],
);

export const userId = () => users.id;
