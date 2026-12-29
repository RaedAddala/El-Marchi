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
        // The S3 client is large, so it is loaded only when used.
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
