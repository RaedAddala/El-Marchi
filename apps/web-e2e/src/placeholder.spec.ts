import { expect, test } from '@playwright/test';

test('the page is rendered on the server with the API status in it', async ({ request }) => {
  const response = await request.get('/');
  const html = await response.text();

  expect(response.status()).toBe(200);
  expect(html).toContain('ng-server-context="ssr"');
  expect(html).toMatch(/data-testid="api-status"[^>]*>ok</);
});

test('the page takes over in the browser without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('El-Marchi');
  await expect(page.getByTestId('api-status')).toHaveText('ok');
  expect(errors).toEqual([]);
});

test('the web server forwards API paths to the API', async ({ request }) => {
  const response = await request.get('/api/v1/health');

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});
