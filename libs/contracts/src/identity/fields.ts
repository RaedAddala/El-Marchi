import * as z from 'zod';

/** An address is compared and stored in lower case, so one person cannot have two accounts by typing it differently. */
export const emailSchema = z.email().max(254).toLowerCase();

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

export const newPasswordSchema = z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH);

export const givenPasswordSchema = z.string().min(1).max(MAX_PASSWORD_LENGTH);

export const PASSWORD_ERROR_CODES = {
  containsEmail: 'contains_email',
} as const;

export const personNameSchema = z.string().trim().min(1).max(100);

export const phoneSchema = z.string().regex(/^\+[1-9]\d{6,14}$/);
