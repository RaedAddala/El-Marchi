import * as z from 'zod/mini';

/** Lower case, so that one address cannot have two accounts. */
export const emailSchema = z.email().check(z.maxLength(254), z.toLowerCase());

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

export const newPasswordSchema = z
  .string()
  .check(z.minLength(MIN_PASSWORD_LENGTH), z.maxLength(MAX_PASSWORD_LENGTH));

export const givenPasswordSchema = z
  .string()
  .check(z.minLength(1), z.maxLength(MAX_PASSWORD_LENGTH));

export const PASSWORD_ERROR_CODES = {
  containsEmail: 'contains_email',
} as const;

export const personNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));

export const phoneSchema = z.string().check(z.regex(/^\+[1-9]\d{6,14}$/));
