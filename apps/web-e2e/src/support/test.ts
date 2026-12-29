import { type APIResponse, test as base, expect, type Page, type Route } from '@playwright/test';
import { randomInt } from 'node:crypto';

interface Fixtures {
  readonly visitor: Record<string, string>;
  readonly hasMail: boolean;
  readonly complaints: string[];
}

/** A new address for each test, because the API limits requests by address. */
export const anotherVisitor = (): Record<string, string> => ({
  'X-Forwarded-For': `198.18.${randomInt(256)}.${randomInt(1, 255)}`,
});

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures it depends on from here
  visitor: async ({}, use) => {
    await use(anotherVisitor());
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
        const isRefusal = message.text().startsWith('Failed to load resource');
        const isRemark = message.text().includes('bounce tracker');
        // What Firefox was still loading when the page was left.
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

/** Waits until the page is hydrated: before that, a form is sent natively. */
export async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  // Firefox sometimes never reports it, with every request answered.
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

/** Playwright cannot unpack zstd, which Firefox asks for. */
export const refetch = (route: Route): Promise<APIResponse> =>
  route.fetch({ headers: { ...route.request().headers(), 'accept-encoding': 'gzip' } });

export { expect };
