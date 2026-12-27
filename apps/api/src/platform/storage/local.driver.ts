import { Disk } from 'flydrive';
import { FSDriver } from 'flydrive/drivers/fs';
import { access, constants, mkdir } from 'node:fs/promises';
import { MEDIA_PATH } from './local-media.js';
import type { StorageDriver } from './storage.driver.js';

export function localDriver(root: string): StorageDriver {
  return {
    disk: new Disk(new FSDriver({ location: root, visibility: 'public' })),
    publicBase: MEDIA_PATH,
    check: async () => {
      // The folder is the operator's validated setting, not something a request names.
      /* eslint-disable security/detect-non-literal-fs-filename */
      await mkdir(root, { recursive: true });
      await access(root, constants.R_OK | constants.W_OK);
      /* eslint-enable security/detect-non-literal-fs-filename */
    },
    close: () => undefined,
  };
}
