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

  read(key: string): Promise<Uint8Array> {
    return this.driver.disk.getBytes(key);
  }

  /** The keys of all files, a page at a time: there can be very many. */
  async *pages(): AsyncGenerator<string[]> {
    let paginationToken: string | undefined;
    do {
      // eslint-disable-next-line no-await-in-loop -- each page names the next
      const page = await this.driver.disk.listAll('/', {
        recursive: true,
        ...(paginationToken !== undefined && { paginationToken }),
      });
      yield [...page.objects].flatMap((entry) => ('key' in entry ? [entry.key] : []));
      ({ paginationToken } = page);
    } while (paginationToken);
  }

  async writtenAt(key: string): Promise<Date> {
    return (await this.driver.disk.getMetaData(key)).lastModified;
  }

  publicUrl(key: string): string {
    return `${this.driver.publicBase}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  check(): Promise<void> {
    return this.driver.check();
  }
}
