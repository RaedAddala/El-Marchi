import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express, { type Request } from 'express';
import { join } from 'node:path';
import type { VisitContext } from './app/core/visit-context';
import { forwardToApi } from './server/forward';
import { HOSTS, PORT, PUBLIC_ORIGIN, TRUSTED_PROXIES } from './server/settings';
import { robots, siteMap } from './server/site-map';

const browserDistFolder = join(import.meta.dirname, '../browser');

/** The build puts a hash of the content into a file's name, so such a file never changes. */
const HAS_HASH = /-[A-Z0-9]{8}\.\w+$/;

const app = express();
const angularApp = new AngularNodeAppEngine({ allowedHosts: HOSTS });
app.set('trust proxy', TRUSTED_PROXIES);
app.disable('x-powered-by');

const originOf = (req: Request): string =>
  PUBLIC_ORIGIN ?? `${req.protocol}://${req.get('host') ?? 'localhost'}`;

app.use(['/api', '/media'], forwardToApi);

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
      await writeResponseToNodeResponse(response, res);
    })
    .catch(next);
});

if (isMainModule(import.meta.url)) {
  app.listen(PORT, (error) => {
    if (error) {
      throw error;
    }
    console.info(`Web server listening on port ${PORT}`);
  });
}

/** Used by the Angular CLI: the development server and the build. */
export const reqHandler = createNodeRequestHandler(app);
