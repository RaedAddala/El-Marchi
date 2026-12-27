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
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const moment = () => timestamp({ withTimezone: true });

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
    createdAt: moment().notNull().defaultNow(),
    updatedAt: moment().notNull().defaultNow(),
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
  updatedAt: moment().notNull().defaultNow(),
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
    /** What the token in use was derived with from the one before it; see `session-tokens.ts`. */
    renewalSalt: text(),
    rotatedAt: moment().notNull(),
    /** When the client first presented the token in use; null until it has. */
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
    /** The address the mail went to, and so the one that using the link proves. */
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
    /** Keyed hash of the code; null until the mail with it is written. */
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
    createdAt: moment().notNull().defaultNow(),
  },
  (table) => [
    index('auth_events_user_id').on(table.userId, table.createdAt),
    index('auth_events_actor_id').on(table.actorId),
    index('auth_events_created_at').on(table.createdAt),
  ],
);

export const userId = () => users.id;
