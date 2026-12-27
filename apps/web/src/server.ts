import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express, { type Request } from 'express';
import { join } from 'node:path';
import process from 'node:process';
import type { VisitContext } from './app/core/visit-context';
import { answerFault } from './server/faults';
import { forwardToApi } from './server/forward';
import { policyFor, secure } from './server/security';
import { HOSTS, PORT, PUBLIC_ORIGIN, TRUSTED_PROXIES } from './server/settings';
import { robots, siteMap } from './server/site-map';

const browserDistFolder = join(import.meta.dirname, '../browser');

const SHUTDOWN_GRACE_MS = 10_000;

/** The build puts a hash of the content into a file's name, so such a file never changes. */
const HAS_HASH = /-[A-Z0-9]{8}\.\w+$/;

const app = express();
const angularApp = new AngularNodeAppEngine({ allowedHosts: HOSTS });
app.set('trust proxy', TRUSTED_PROXIES);
app.disable('x-powered-by');

const originOf = (req: Request): string =>
  PUBLIC_ORIGIN ?? `${req.protocol}://${req.get('host') ?? 'localhost'}`;

app.use(secure);
app.use(['/api', '/media'], forwardToApi);

app.get('/health/live', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ status: 'ok' });
});

/** Where password managers send somebody whose password is known to others. */
app.get('/.well-known/change-password', (_req, res) => {
  res.redirect('/account/security');
});

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(robots(originOf(req)));
});

app.get(/^\/sitemap(?:-(\w+))?\.xml$/, (req, res, next) => {
  siteMap(originOf(req), req.params[0], req.ip)
    .then((xml) => {
      if (xml === undefined) next();
      else res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
    })
    .catch(next);
});

app.use(
  express.static(browserDistFolder, {
    index: false,
    redirect: false,
    setHeaders: (res, path) => {
      res.set(
        'Cache-Control',
        HAS_HASH.test(path) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      );
    },
  }),
);

app.use((req, res, next) => {
  const visit: VisitContext = {
    ...(req.ip !== undefined && { address: req.ip }),
    ...(PUBLIC_ORIGIN !== undefined && { publicOrigin: PUBLIC_ORIGIN }),
  };
  angularApp
    .handle(req, visit)
    .then(async (response) => {
      if (!response) {
        next();
        return;
      }
      // A page made for somebody signed in, and anything but a page, is that visitor's alone.
      const isPersonal = /(?:session|challenge)=/.test(req.get('cookie') ?? '');
      const isCacheable = response.status === 200 && response.headers.has('Cache-Control');
      if (isPersonal || !isCacheable) response.headers.set('Cache-Control', 'private, no-store');
      response.headers.append('Vary', 'Cookie');
      if (response.headers.get('Content-Type')?.startsWith('text/html') !== true) {
        await writeResponseToNodeResponse(response, res);
        return;
      }
      const html = await response.text();
      response.headers.set('Content-Security-Policy', policyFor(html));
      await writeResponseToNodeResponse(new Response(html, response), res);
    })
    .catch(next);
});

app.use(answerFault);

if (isMainModule(import.meta.url)) {
  const server = app.listen(PORT, (error) => {
    if (error) {
      throw error;
    }
    console.info(`Web server listening on port ${PORT}`);
  });
  // Longer than the proxy in front: it would send a request into a connection just closed.
  server.keepAliveTimeout = 65_000;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      server.close();
      setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS).unref();
    });
  }
}

/** Used by the Angular CLI: the development server and the build. */
export const reqHandler = createNodeRequestHandler(app);
