import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { CONFIG, type Config } from '../config/config.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { localDriver } from './local.driver.js';
import { MediaService } from './media.service.js';
import { STORAGE_DRIVER, type StorageDriver } from './storage.driver.js';
import { StorageService } from './storage.service.js';

@Module({
  imports: [JobsModule],
  providers: [
    {
      provide: STORAGE_DRIVER,
      inject: [CONFIG],
      useFactory: async ({ storage }: Config): Promise<StorageDriver> => {
        if (storage.driver === 'local') return localDriver(storage.root);
        // Loaded only when it is the driver in use: the client for S3 is large,
        // and a store that keeps its files on disk never needs it.
        const { s3Driver } = await import('./s3.driver.js');
        return s3Driver(storage);
      },
    },
    StorageService,
    MediaService,
  ],
  exports: [StorageService, MediaService],
})
export class StorageModule implements OnApplicationShutdown {
  constructor(@Inject(STORAGE_DRIVER) private readonly driver: StorageDriver) {}

  onApplicationShutdown(): void {
    this.driver.close();
  }
}
