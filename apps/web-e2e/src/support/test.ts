import { test as base, expect, type Page } from '@playwright/test';
import { randomInt } from 'node:crypto';

interface Fixtures {
  readonly visitor: Record<string, string>;
  readonly hasMail: boolean;
  readonly complaints: string[];
}

// eslint-disable-next-line sonarjs/no-hardcoded-passwords -- the seed prints it, and refuses to run in production
export const SEEDED_PASSWORD = 'souk-of-many-lamps';

const someAddress = (): string => `198.18.${randomInt(256)}.${randomInt(1, 255)}`;

export const test = base.extend<Fixtures>({
  // Each test is another visitor: the API limits how often one address may ask.
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures it depends on from here
  visitor: async ({}, use) => {
    await use({ 'X-Forwarded-For': someAddress() });
  },
  extraHTTPHeaders: async ({ visitor }, use) => {
    await use(visitor);
  },
  hasMail: async ({ request }, use) => {
    const config = await request.get('/api/v1/config');
    await use(((await config.json()) as { mailEnabled: boolean }).mailEnabled);
  },
  complaints: [
    async ({ page }, use) => {
      const complaints: string[] = [];
      page.on('pageerror', (error) => complaints.push(error.message));
      page.on('console', (message) => {
        // The browser reports each refused request; what the page makes of it is what is tested.
        const isRefusal = message.text().startsWith('Failed to load resource');
        // Firefox's own remark about a site that is visited and never clicked.
        const isRemark = message.text().includes('bounce tracker');
        // What Firefox had not finished loading when the page was left: a font, a script.
        const isCancelled = /status=2152398850|Loading failed for the module/.test(message.text());
        const isBad = message.type() === 'error' || message.type() === 'warning';
        if (isBad && !isRefusal && !isRemark && !isCancelled) complaints.push(message.text());
      });
      await use(complaints);
      expect(complaints).toEqual([]);
    },
    { auto: true },
  ],
});

/** Opens a page and waits until it answers to clicks: before that, a form is sent the old way. */
export async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  // In Firefox the signal is missing now and then, with every request answered.
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

export { expect };
