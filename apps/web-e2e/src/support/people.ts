import type { APIRequestContext, Page } from '@playwright/test';
import { ORIGIN } from './origin.js';
import { expect, open } from './test.js';
import { type Locale, TEXTS } from './texts.js';

// eslint-disable-next-line sonarjs/no-hardcoded-passwords -- the seed prints it, and refuses to run in production
export const SEEDED_PASSWORD = 'souk-of-many-lamps';

export async function send(
  request: APIRequestContext,
  path: string,
  data: object,
): Promise<unknown> {
  const headers = { Origin: ORIGIN, 'X-CSRF-Protection': '1' };
  const answer = await request.post(`/api/v1/${path}`, { data, headers });
  expect(answer.ok(), await answer.text()).toBe(true);
  return answer.status() === 204 ? undefined : answer.json();
}

export async function signIn({ request }: Page, who: string): Promise<void> {
  await send(request, 'auth/login', { email: `${who}@seed.example`, password: SEEDED_PASSWORD });
}

export async function signInByForm(
  page: Page,
  locale: Locale,
  email: string,
  password = SEEDED_PASSWORD,
): Promise<void> {
  const { fields, signIn: texts } = TEXTS[locale];
  if (!page.url().includes('/sign-in?')) await open(page, `/${locale}/sign-in`);
  await page.getByLabel(fields.email).fill(email);
  await page.getByLabel(fields.password, { exact: true }).fill(password);
  await page.getByRole('main').getByRole('button', { name: texts.submit }).click();
}
