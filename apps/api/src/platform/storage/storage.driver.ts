import type { Disk } from 'flydrive';

export interface StorageDriver {
  readonly disk: Disk;
  readonly publicBase: string;
  check(): Promise<void>;
  close(): void;
}

export const STORAGE_DRIVER = Symbol('STORAGE_DRIVER');

export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
