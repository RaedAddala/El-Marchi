import { IntlMessageFormat } from 'intl-messageformat';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';

export const NOTICES = [
  'new_device',
  'password_changed',
  'email_changed',
  'two_factor_enabled',
  'two_factor_disabled',
  'session_replayed',
] as const;

const MAIL_TEMPLATES = [
  'verify_email',
  'account_exists',
  'password_reset',
  'confirm_new_email',
  'two_factor_code',
  'account_deleted',
  'order_placed',
  ...NOTICES,
] as const;

export type MailTemplate = (typeof MAIL_TEMPLATES)[number];

const text = z.string().min(1);

const textsSchema = z.object({
  common: z.object({
    greeting: text,
    link_hint: text,
    details: text,
    advice: text,
    sender: text,
    delivery: text,
    total: text,
    tax: text,
  }),
  ...(Object.fromEntries(
    MAIL_TEMPLATES.map((name) => [
      name,
      z.object({ subject: text, body: text, action: text.optional() }),
    ]),
  ) as Record<
    MailTemplate,
    z.ZodObject<{ subject: typeof text; body: typeof text; action: z.ZodOptional<typeof text> }>
  >),
});

export type MailTexts = z.output<typeof textsSchema>;

export async function loadMailTexts(locale: string): Promise<MailTexts> {
  const file = fileURLToPath(import.meta.resolve(`@el-marchi/i18n/messages/mail/${locale}.json`));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the locale is one of the registry's
  return textsSchema.parse(JSON.parse(await readFile(file, 'utf8')));
}

export function format(
  message: string,
  locale: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return String(
    new IntlMessageFormat(message, locale, undefined, { ignoreTag: true }).format(values),
  );
}
