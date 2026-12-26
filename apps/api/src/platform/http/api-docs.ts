import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiReference } from '@scalar/nestjs-api-reference';
import type { Request, Response } from 'express';
import { API_TITLE, describeApi, type ApiDescription } from './api-description.js';

export const API_DOCS_PATH = '/api/docs';
export const OPENAPI_DOCUMENT_PATH = `${API_DOCS_PATH}/openapi.json`;

/**
 * Serves the API description and a page to browse it. For development only:
 * the page loads its script from a public CDN and is sent without the API's
 * security headers, so it is mounted before them.
 */
export function mountApiDocs(app: NestExpressApplication): void {
  // Built on first use: the routes are known only once the application has started.
  let description: ApiDescription | undefined;

  app.use(OPENAPI_DOCUMENT_PATH, (_request: Request, response: Response) => {
    description ??= describeApi(app);
    response.json(description);
  });
  app.use(API_DOCS_PATH, apiReference({ url: OPENAPI_DOCUMENT_PATH, pageTitle: API_TITLE }));
}
