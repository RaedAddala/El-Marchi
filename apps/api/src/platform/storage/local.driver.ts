import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { Disk } from 'flydrive';
import { FSDriver } from 'flydrive/drivers/fs';
import { access, constants, mkdir } from 'node:fs/promises';
import { IMMUTABLE_CACHE_CONTROL, type StorageDriver } from './storage.driver.js';

const MEDIA_PATH = '/media';

export function localDriver(root: string): StorageDriver {
  return {
    disk: new Disk(new FSDriver({ location: root, visibility: 'public' })),
    publicBase: MEDIA_PATH,
    check: async () => {
      /* eslint-disable security/detect-non-literal-fs-filename */
      await mkdir(root, { recursive: true });
      await access(root, constants.R_OK | constants.W_OK);
      /* eslint-enable security/detect-non-literal-fs-filename */
    },
    close: () => undefined,
  };
}

/** For development and tests; in production Caddy serves the folder. */
export function serveLocalMedia(app: NestExpressApplication, root: string): void {
  app.useStaticAssets(root, {
    prefix: MEDIA_PATH,
    // A stored key never starts with a dot.
    dotfiles: 'ignore',
    index: false,
    redirect: false,
    setHeaders: (response: Response) => {
      response.setHeader('Cache-Control', IMMUTABLE_CACHE_CONTROL);
    },
  });
  // A refusal must not keep the headers of the file, which allow caching for a year.
  app.use(
    MEDIA_PATH,
    (error: unknown, _request: Request, response: Response, next: NextFunction) => {
      for (const header of ['ETag', 'Last-Modified', 'Accept-Ranges'])
        response.removeHeader(header);
      response.setHeader('Cache-Control', 'no-store');
      next(error);
    },
  );
}
