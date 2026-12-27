import { Inject, Injectable } from '@nestjs/common';
import { IMMUTABLE_CACHE_CONTROL, STORAGE_DRIVER, type StorageDriver } from './storage.driver.js';

/**
 * Every stored file is public. A key is written once, so that copies can be cached for a year:
 * new content gets a new key.
 */
@Injectable()
export class StorageService {
  constructor(@Inject(STORAGE_DRIVER) private readonly driver: StorageDriver) {}

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.driver.disk.put(key, bytes, {
      contentType,
      cacheControl: IMMUTABLE_CACHE_CONTROL,
      visibility: 'public',
    });
  }

  async delete(key: string): Promise<void> {
    await this.driver.disk.delete(key);
  }

  publicUrl(key: string): string {
    return `${this.driver.publicBase}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  check(): Promise<void> {
    return this.driver.check();
  }
}
