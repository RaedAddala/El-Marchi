import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

// Built assets have a content hash in their name, so they can be cached for a year.
app.use(express.static(browserDistFolder, { maxAge: '1y', index: false, redirect: false }));

// Everything else is rendered by Angular.
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then(async (response) => {
      if (response) {
        await writeResponseToNodeResponse(response, res);
      } else {
        next();
      }
    })
    .catch(next);
});

if (isMainModule(import.meta.url)) {
  const port = process.env['WEB_PORT'] ?? 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }
    console.info(`Web server listening on port ${port}`);
  });
}

/** Used by the Angular CLI: the development server and the build. */
export const reqHandler = createNodeRequestHandler(app);
