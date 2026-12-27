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

test('answers for its own name only, and says when an address is not one', async ({ request }) => {
  const foreign = await request.get('/fr', { headers: { Host: 'elsewhere.example' } });
  expect(foreign.status()).toBe(400);
  const broken = await request.get('/fr/%E0%A4%A');
  expect(broken.status()).toBe(400);
  expect(await broken.text()).toContain('Cette adresse n’est pas valable.');
});

test('leads a password manager to where the password is changed', async ({ request }) => {
  const response = await request.get('/.well-known/change-password', { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  expect(response.headers()['location']).toBe('/account/security');
});

test('names its pages to search engines', async ({ request }) => {
  const index = await (await request.get('/sitemap.xml')).text();
  expect(index).toContain('/sitemap-1.xml');
  const products = await (await request.get('/sitemap-1.xml')).text();
  expect(products).toMatch(/<loc>http:\/\/localhost:4100\/fr\/products\/[^<]+<\/loc>/);
});

test('finishes what it is asked for before it stops', async () => {
  const asked = Promise.withResolvers<true>();
  const released = Promise.withResolvers<true>();
  const api = createServer((_request, response) => {
    asked.resolve(true);
    void released.promise.then(() => response.end('the answer'));
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const { port } = api.address() as AddressInfo;

  const web = spawn(process.execPath, ['dist/server/server.mjs'], {
    cwd: join(import.meta.dirname, '../../web'),
    env: { ...process.env, WEB_PORT: '4101', API_INTERNAL_URL: `http://127.0.0.1:${port}` },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const ended = once(web, 'exit');
  await once(web.stdout, 'data');

  const answer = fetch('http://localhost:4101/api/v1/slow');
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

  expect(await (await answer).text()).toBe('the answer');
  expect(await ended).toEqual([0, null]);
  api.close();
});
