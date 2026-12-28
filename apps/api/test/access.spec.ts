import { CSRF_HEADER, problemSchema, ROLES, type Role } from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { startTestApp, type TestApp } from './support/app.js';
import { byCodeUnit } from './support/order.js';
import { addPerson, holding, newAddress, PASSWORD, sessionOf, signedIn } from './support/people.js';
import { runSql } from './support/postgres.js';
import { listRoutes } from './support/routes.js';
import { SamplesController, UndecidedController } from './support/samples.js';

const EVERYONE: readonly Role[] = ROLES;

const MATRIX: Readonly<Record<string, 'public' | readonly Role[]>> = {
  'GET /api/v1/config': 'public',
  'POST /api/v1/client-errors': 'public',
  'GET /api/v1/search/suggestions': 'public',
  'GET /api/v1/jobs/failed': ['admin'],
  'POST /api/v1/jobs/failed/retry': ['admin'],
  'DELETE /api/v1/jobs/failed/:id': ['admin'],
  'GET /api/v1/health/live': 'public',
  'GET /api/v1/health/ready': 'public',
  'POST /api/v1/auth/signup': 'public',
  'POST /api/v1/auth/login': 'public',
  'POST /api/v1/auth/two-factor/verify': 'public',
  'POST /api/v1/auth/two-factor/resend': 'public',
  'POST /api/v1/auth/forgot-password': 'public',
  'POST /api/v1/auth/reset-password': 'public',
  'POST /api/v1/auth/confirm-email': 'public',
  'POST /api/v1/auth/logout': EVERYONE,
  'POST /api/v1/auth/logout-all': EVERYONE,
  'POST /api/v1/auth/confirm-password': EVERYONE,
  'POST /api/v1/auth/password': EVERYONE,
  'GET /api/v1/me': EVERYONE,
  'PATCH /api/v1/me': EVERYONE,
  'POST /api/v1/me/email': EVERYONE,
  'GET /api/v1/me/export': EVERYONE,
  'POST /api/v1/me/email/verification': EVERYONE,
  'POST /api/v1/me/two-factor': EVERYONE,
  'GET /api/v1/me/activity': EVERYONE,
  'GET /api/v1/me/sessions': EVERYONE,
  'DELETE /api/v1/me/sessions/:id': EVERYONE,
  'GET /api/v1/users': ['admin', 'manager'],
  'GET /api/v1/users/:id': ['admin', 'manager'],
  'PATCH /api/v1/users/:id': ['admin'],
  'POST /api/v1/users/:id/disable': ['admin'],
  'POST /api/v1/users/:id/enable': ['admin'],
  'POST /api/v1/users/:id/reset-password': ['admin'],
  'GET /api/v1/auth-events': ['admin'],
  'GET /api/v1/settings/security': ['admin'],
  'GET /api/v1/cart': 'public',
  'DELETE /api/v1/cart': 'public',
  'POST /api/v1/cart/lines': 'public',
  'PATCH /api/v1/cart/lines/:productId': 'public',
  'DELETE /api/v1/cart/lines/:productId': 'public',
  'POST /api/v1/cart/merge': EVERYONE,
  'GET /api/v1/sellers': 'public',
  'GET /api/v1/sellers/managed': ['admin', 'manager'],
  'POST /api/v1/sellers': ['admin', 'manager'],
  'GET /api/v1/sellers/:id': ['admin', 'manager'],
  'PATCH /api/v1/sellers/:id': ['admin', 'manager'],
  'POST /api/v1/sellers/:id/suspend': ['admin', 'manager'],
  'POST /api/v1/sellers/:id/reopen': ['admin', 'manager'],
  'GET /api/v1/categories': 'public',
  'POST /api/v1/categories/order': ['admin', 'manager'],
  'POST /api/v1/categories': ['admin', 'manager'],
  'GET /api/v1/categories/:id': ['admin', 'manager'],
  'PATCH /api/v1/categories/:id': ['admin', 'manager'],
  'DELETE /api/v1/categories/:id': ['admin', 'manager'],
  'GET /api/v1/products': 'public',
  'GET /api/v1/products/by-slug/:slug': 'public',
  'GET /api/v1/products/slugs': 'public',
  'GET /api/v1/products/:id/related': 'public',
  'GET /api/v1/products/managed': ['admin', 'manager', 'seller'],
  'POST /api/v1/products': ['admin', 'manager', 'seller'],
  'GET /api/v1/products/:id': ['admin', 'manager', 'seller'],
  'PATCH /api/v1/products/:id': ['admin', 'manager', 'seller'],
  'POST /api/v1/products/:id/publish': ['admin', 'manager', 'seller'],
  'POST /api/v1/products/:id/unpublish': ['admin', 'manager', 'seller'],
  'POST /api/v1/products/:id/archive': ['admin', 'manager', 'seller'],
  'POST /api/v1/products/:id/restore': ['admin', 'manager', 'seller'],
  'POST /api/v1/products/:id/order-images': ['admin', 'manager', 'seller'],
  'POST /api/v1/products/:productId/images': ['admin', 'manager', 'seller'],
  'DELETE /api/v1/products/:productId/images/:id': ['admin', 'manager', 'seller'],
  'PATCH /api/v1/settings/security': ['admin'],
  'GET /api/v1/places': 'public',
  'GET /api/v1/me/shop': ['admin', 'manager', 'seller'],
  'GET /api/v1/sellers/:sellerId/shipping': ['admin', 'manager', 'seller'],
  'PATCH /api/v1/sellers/:sellerId/shipping': ['admin', 'manager', 'seller'],
  'GET /api/v1/me/addresses': EVERYONE,
  'POST /api/v1/me/addresses': EVERYONE,
  'PATCH /api/v1/me/addresses/:id': EVERYONE,
  'DELETE /api/v1/me/addresses/:id': EVERYONE,
  'GET /api/v1/me/checkout': EVERYONE,
  'GET /api/v1/me/orders': EVERYONE,
  'POST /api/v1/me/orders': EVERYONE,
  'GET /api/v1/me/orders/:id': EVERYONE,
  'POST /api/v1/me/orders/:id/cancel': EVERYONE,
  'GET /api/v1/orders/:id': ['admin', 'manager'],
  'GET /api/v1/reports/orders': ['admin', 'manager', 'seller'],
  'GET /api/v1/reports/sales': ['admin', 'manager', 'seller'],
  'POST /api/v1/orders/:id/confirm-payment': ['admin', 'manager'],
  'POST /api/v1/me/orders/:id/pay': EVERYONE,
  'POST /api/v1/payments/webhooks/:provider': 'public',
  'GET /api/v1/payments/webhooks/:provider': 'public',
  'POST /api/v1/orders/:orderId/refunds': ['admin', 'manager'],
  'GET /api/v1/refunds': ['admin', 'manager'],
  'POST /api/v1/refunds/:id/confirm': ['admin', 'manager'],
  'GET /api/v1/seller-orders': ['admin', 'manager', 'seller'],
  'GET /api/v1/seller-orders/:id': ['admin', 'manager', 'seller'],
  'POST /api/v1/seller-orders/:id/confirm': ['admin', 'manager', 'seller'],
  'POST /api/v1/seller-orders/:id/ship': ['admin', 'manager', 'seller'],
  'POST /api/v1/seller-orders/:id/deliver': ['admin', 'manager', 'seller'],
  'POST /api/v1/seller-orders/:id/cancel': ['admin', 'manager', 'seller'],
  // The last: afterwards there is nobody left to ask the others.
  'POST /api/v1/me/delete': EVERYONE,
};

const NEEDS_THE_PASSWORD_AGAIN = [
  'POST /api/v1/auth/password',
  'POST /api/v1/me/email',
  'POST /api/v1/me/delete',
  'POST /api/v1/me/two-factor',
  'PATCH /api/v1/settings/security',
  'PATCH /api/v1/users/:id',
  'POST /api/v1/users/:id/disable',
  'POST /api/v1/users/:id/enable',
  'POST /api/v1/users/:id/reset-password',
  'POST /api/v1/orders/:orderId/refunds',
  'POST /api/v1/refunds/:id/confirm',
];

const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;

describe('who may call the API', () => {
  let api: TestApp;
  let routes: ReturnType<typeof listRoutes>;

  beforeAll(async () => {
    api = await startTestApp({
      env: { TRUST_PROXY: '1' },
      controllers: [SamplesController, UndecidedController],
    });
    routes = listRoutes(api.app).filter(
      (route) => route.controller !== SamplesController && route.controller !== UndecidedController,
    );
  });

  afterAll(async () => {
    await api.close();
  });

  const call = (name: string, token?: string) => {
    const [method = '', path = ''] = name.split(' ');
    const agent = token === undefined ? api.browser() : holding(api, token);
    const verb = method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
    const asked = agent[verb](
      path.replace(/:(?:id|productId)/g, () => randomUUID()).replace(':slug', 'nothing'),
    ).set('X-Forwarded-For', newAddress());
    const takesJson = (verb === 'post' || verb === 'patch') && !path.endsWith('/images');
    return takesJson ? asked.send({}) : asked;
  };

  it('is decided for every route there is', () => {
    expect(routes.map(({ name }) => name).sort(byCodeUnit)).toEqual(
      Object.keys(MATRIX).sort(byCodeUnit),
    );
  });

  it('is only signed-in people, except where a route is public', async () => {
    for (const [name, allowed] of Object.entries(MATRIX)) {
      const response = await call(name);
      const { status } = response;
      if (allowed === 'public') {
        expect(status === 401 ? codeOf(response) : '', name).not.toBe('unauthenticated');
      } else expect(status, name).toBe(401);
    }
  });

  it.each(ROLES)('follows the role: %s', async (role) => {
    const person = await addPerson(api, role);
    for (const [name, allowed] of Object.entries(MATRIX)) {
      if (allowed === 'public') continue;
      const response = await call(name, await sessionOf(api, person));

      if (allowed.includes(role)) expect([401, 403], name).not.toContain(response.status);
      else {
        expect(response.status, name).toBe(403);
        expect(codeOf(response), name).toBe('forbidden');
      }
    }
  });

  it('may be kept by a cache only where the answer is the same for everyone', () => {
    const kept = routes.filter(({ contract }) => contract.cache);
    expect(kept.length).toBeGreaterThan(0);
    for (const { name, contract } of kept) {
      expect(name).toMatch(/^GET /);
      expect(contract.access, name).toEqual({ kind: 'public' });
    }
  });

  it('is nobody, when a route does not say', async () => {
    const browser = await signedIn(api, await addPerson(api, 'admin'));

    const response = await browser.get('/api/v1/undecided/open').expect(403);

    expect(codeOf(response)).toBe('forbidden');
  });

  describe('when the password was given long ago', () => {
    it('is held up on exactly the routes that do lasting harm', () => {
      const asking = routes.filter(({ contract }) => contract.recentAuth);

      expect(asking.map(({ name }) => name).sort(byCodeUnit)).toEqual(
        [...NEEDS_THE_PASSWORD_AGAIN].sort(byCodeUnit),
      );
    });

    it.each(NEEDS_THE_PASSWORD_AGAIN)('has to give it again for %s', async (name) => {
      const person = await addPerson(api, 'admin');
      const token = await sessionOf(api, person);
      await runSql(
        api.database.url,
        `update sessions set reauth_at = now() - interval '10 minutes 5 seconds' where user_id = '${person.id}'`,
      );

      expect(codeOf(await call(name, token))).toBe('recent_auth_required');
      await holding(api, token)
        .post('/api/v1/auth/confirm-password')
        .send({ password: PASSWORD })
        .expect(204);
      expect((await call(name, token)).status).not.toBe(403);
    });
  });

  describe('from another site', () => {
    const PUBLIC_ORIGIN = 'http://localhost:4200';
    const header = { [CSRF_HEADER]: '1' };

    const signOut = async (headers: Record<string, string>) => {
      const token = await sessionOf(api, await addPerson(api));
      return request(api.app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('X-Forwarded-For', newAddress())
        .set('Cookie', `session=${token}`)
        .set(headers);
    };

    it.each<[string, Record<string, string>]>([
      ['without the header', { 'Sec-Fetch-Site': 'same-origin' }],
      ['with another value in it', { 'Sec-Fetch-Site': 'same-origin', [CSRF_HEADER]: 'yes' }],
      ['from another site', { ...header, 'Sec-Fetch-Site': 'cross-site' }],
      ['from another subdomain', { ...header, 'Sec-Fetch-Site': 'same-site' }],
      ['from the address bar', { ...header, 'Sec-Fetch-Site': 'none' }],
      ['from a foreign origin', { ...header, Origin: 'https://evil.example' }],
      ['from an origin that only starts alike', { ...header, Origin: `${PUBLIC_ORIGIN}0` }],
      ['from an origin without a name', { ...header, Origin: 'null' }],
      ['that says nothing about where it is from', header],
      [
        'that names our origin against the word of the browser',
        { ...header, 'Sec-Fetch-Site': 'cross-site', Origin: PUBLIC_ORIGIN },
      ],
    ])('refuses a change %s', async (_how, headers) => {
      const response = await signOut(headers);

      expect(response.status).toBe(403);
      expect(codeOf(response)).toBe('csrf_rejected');
    });

    it('accepts a change from our own pages, also in a browser that only names the origin', async () => {
      expect((await signOut({ ...header, 'Sec-Fetch-Site': 'same-origin' })).status).toBe(204);
      expect((await signOut({ ...header, Origin: PUBLIC_ORIGIN })).status).toBe(204);
    });

    it('refuses to sign somebody in, too', async () => {
      const { email } = await addPerson(api);

      const response = await request(api.app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Sec-Fetch-Site', 'cross-site')
        .set(CSRF_HEADER, '1')
        .send({ email, password: PASSWORD });

      expect(codeOf(response)).toBe('csrf_rejected');
    });

    it.each(['application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/plain'])(
      'refuses a body of the kind a form sends: %s',
      async (type) => {
        const { email } = await addPerson(api);

        const response = await api
          .browser()
          .post('/api/v1/auth/login')
          .set('Content-Type', type)
          .send(JSON.stringify({ email, password: PASSWORD }))
          .expect(415);

        expect(codeOf(response)).toBe('unsupported_media_type');
      },
    );

    it('is let in by the routes for payment providers, and by no others', () => {
      const open = routes.filter(({ contract }) => contract.webhook);
      expect(open.map(({ name }) => name)).toEqual([
        'POST /api/v1/payments/webhooks/:provider',
        'GET /api/v1/payments/webhooks/:provider',
      ]);
    });

    it('lets anyone read, whatever led them here', async () => {
      const token = await sessionOf(api, await addPerson(api));

      await request(api.app.getHttpServer())
        .get('/api/v1/me')
        .set('Cookie', `session=${token}`)
        .set('Sec-Fetch-Site', 'cross-site')
        .expect(200);
    });
  });

  it('is asked after the rate limit, which costs no query', async () => {
    const address = newAddress();
    const ask = () => api.browser().get('/api/v1/me').set('X-Forwarded-For', address);
    const statuses = new Set<number>();
    for (let batch = 0; batch < 7; batch += 1) {
      const answers = await Promise.all(Array.from({ length: 50 }, () => ask()));
      for (const answer of answers) statuses.add(answer.status);
    }

    expect([...statuses].sort((a, b) => a - b)).toEqual([401, 429]);
    // Refused for the limit, not for where it came from: the limit is asked first.
    const change = await request(api.app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('X-Forwarded-For', address);
    expect(change.status).toBe(429);
  });

  describe('and what is never in an answer', () => {
    const SECRET = /password|hash|token|salt|secret|credential/i;

    it('is a field for a secret, in any answer a route declares', () => {
      const fields = new Set<string>();
      for (const { contract } of routes) {
        if (!contract.response?.schema) continue;
        JSON.stringify(z.toJSONSchema(contract.response.schema), (key, value: unknown) => {
          if (key === 'properties')
            Object.keys(value as object).forEach((name) => fields.add(name));
          return value;
        });
      }

      expect(fields).toContain('email');
      expect([...fields].filter((name) => SECRET.test(name))).toEqual([]);
    });

    it('is a secret itself', async () => {
      const person = await addPerson(api, 'admin');
      const token = await sessionOf(api, person);
      const stored = await runSql<Record<string, string>>(
        api.database.url,
        `select password_hash, token_hash from credentials join sessions using (user_id) where user_id = '${person.id}'`,
      );
      const secrets = [token, ...Object.values(stored[0] ?? {})];
      expect(secrets).toHaveLength(3);

      for (const path of [
        '/api/v1/me',
        '/api/v1/me/sessions',
        '/api/v1/me/activity',
        `/api/v1/users/${person.id}`,
        '/api/v1/users?pageSize=100',
        '/api/v1/auth-events',
      ]) {
        const { text } = await holding(api, token).get(path).expect(200);
        for (const secret of secrets) expect(text, path).not.toContain(secret);
      }
    });
  });

  it('gets answers nobody may keep', async () => {
    const browser = await signedIn(api, await addPerson(api));

    const response = await browser.get('/api/v1/me').expect(200);

    expect((response.headers as Record<string, string>)['cache-control']).toBe('no-store');
  });
});
