import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

test('a page runs its own scripts and no others', async ({ page }) => {
  const complaints: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') complaints.push(message.text());
  });
  for (const address of ['/fr', '/ar/products', '/en/products/red-onions-37', '/fr/sign-in']) {
    const response = await page.goto(address);
    expect(response?.status(), address).toBe(200);
    expect(response?.headers()['content-security-policy']).toContain("script-src 'self' 'sha256-");
    await page.waitForLoadState('networkidle');
  }
  expect(complaints).toEqual([]);

  await page.goto('/fr');
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "taken over"';
    document.body.append(script);
  });
  await expect(page).not.toHaveTitle('taken over');
  expect(complaints.join()).toContain('Content Security Policy');
});

test('every answer has the headers that protect it', async ({ request }) => {
  for (const address of ['/fr', '/robots.txt', '/favicon.svg', '/api/v1/config']) {
    const headers = (await request.get(address)).headers();
    expect(headers['x-content-type-options'], address).toBe('nosniff');
    expect(headers['referrer-policy'], address).toBeTruthy();
    expect(headers['x-powered-by'], address).toBeUndefined();
  }
});

test('a cache may keep what is the same for everybody, and nothing else', async ({ request }) => {
  const rule = async (address: string, headers = {}) =>
    (await request.get(address, { headers })).headers()['cache-control'];
  expect(await rule('/fr/products')).toContain('s-maxage=60');
  expect(await rule('/fr/products', { Cookie: 'session=somebody' })).toBe('private, no-store');
  expect(await rule('/fr/sign-in')).toBe('private, no-store');
  expect(await rule('/fr/products/there-is-none')).toBe('private, no-store');

  const [script = ''] = /main-[A-Z0-9]{8}\.js/.exec(await (await request.get('/fr')).text()) ?? [];
  expect(await rule(`/${script}`)).toBe('public, max-age=31536000, immutable');
});

test('says when an address is not one', async ({ request }) => {
  const broken = await request.get('/fr/%E0%A4');
  expect(broken.status()).toBe(400);
  expect(await broken.text()).toContain('Cette adresse n’est pas valable.');
});

test('leads a password manager to where the password is changed', async ({ request }) => {
  const response = await request.get('/.well-known/change-password', { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  expect(response.headers()['location']).toBe('/account/security');
});

test('finishes what it is asked for before it stops', async () => {
  const asked = Promise.withResolvers<true>();
  const released = Promise.withResolvers<true>();
  const api = createServer((_request, response) => {
    asked.resolve(true);
    void released.promise.then(() => response.writeHead(503).end());
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const { port } = api.address() as AddressInfo;

  const web = spawn(process.execPath, ['dist/server/server.mjs'], {
    cwd: join(import.meta.dirname, '../../web'),
    env: {
      WEB_PORT: '4101',
      PUBLIC_ORIGIN: 'http://localhost:4101',
      API_INTERNAL_URL: `http://127.0.0.1:${port}`,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const ended = once(web, 'exit');
  await once(web.stdout, 'data');

  const page = fetch('http://localhost:4101/fr');
  await asked.promise;
  web.kill('SIGTERM');
  await expect
    .poll(() =>
      fetch('http://localhost:4101/health/live').then(
        () => 'open',
        () => 'closed',
      ),
    )
    .toBe('closed');
  released.resolve(true);

  expect(await (await page).text()).toContain('Le marché est fermé un instant');
  expect(await ended).toEqual([0, null]);
  api.close();
});

test('gives the pictures to be kept, and nothing else of the folder', async ({ request }) => {
  const { items } = (await (await request.get('/api/v1/products?pageSize=1')).json()) as {
    items: [{ image: { variants: [{ url: string }] } }];
  };
  const picture = await request.get(items[0].image.variants[0].url);
  expect(picture.headers()['content-type']).toBe('image/webp');
  expect(picture.headers()['cache-control']).toContain('immutable');

  const missing = await request.get('/media/none.webp');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).toBeUndefined();
});
