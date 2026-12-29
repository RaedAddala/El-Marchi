import { STORAGE_DRIVER, type StorageDriver } from '../../src/platform/storage/storage.driver.js';
import type { TestApp } from './app.js';

export function filesOf(api: TestApp) {
  const { disk, publicBase } = api.app.get<StorageDriver>(STORAGE_DRIVER);
  return {
    read: async (key: string) => Buffer.from(await disk.getBytes(key)),
    exists: (key: string) => disk.exists(key),
    keyOf: ({ url }: { readonly url: string }) => url.slice(`${publicBase}/`.length),
  };
}
