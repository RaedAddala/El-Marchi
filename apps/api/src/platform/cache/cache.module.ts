import { CacheModule as NestCacheModule } from '@nestjs/cache-manager';
import { createKeyv } from '@cacheable/memory';
import { Module } from '@nestjs/common';

/** Longest that another instance shows what this one has changed. */
const KEPT_FOR_MS = 60_000;
const MOST_ENTRIES = 5000;

const memory = NestCacheModule.registerAsync({
  useFactory: () => ({
    stores: [createKeyv({ ttl: KEPT_FOR_MS, lruSize: MOST_ENTRIES })],
    ttl: KEPT_FOR_MS,
  }),
});

@Module({ imports: [memory], exports: [memory] })
export class CacheModule {}
