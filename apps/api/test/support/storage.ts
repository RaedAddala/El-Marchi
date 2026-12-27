import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  S3Client,
  type HeadObjectCommandOutput,
} from '@aws-sdk/client-s3';
import { STORAGE_DRIVER, type StorageDriver } from '../../src/platform/storage/storage.driver.js';
import type { TestApp, TestEnv } from './app.js';

function s3FromEnvironment(): TestEnv | undefined {
  /* eslint-disable n/no-process-env -- the one place a test reads its own configuration */
  const {
    TEST_S3_ENDPOINT: endpoint,
    TEST_S3_REGION: region,
    TEST_S3_BUCKET: bucket,
    TEST_S3_ACCESS_KEY_ID: accessKeyId,
    TEST_S3_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  /* eslint-enable n/no-process-env */
  if (!bucket || !accessKeyId || !secretAccessKey) return undefined;
  return {
    STORAGE_DRIVER: 's3',
    ...(endpoint && { S3_ENDPOINT: endpoint }),
    S3_REGION: region ?? 'us-east-1',
    S3_BUCKET: bucket,
    S3_ACCESS_KEY_ID: accessKeyId,
    S3_SECRET_ACCESS_KEY: secretAccessKey,
    S3_PUBLIC_URL: 'https://files.example.test/',
  };
}

const S3_ENV = s3FromEnvironment();

interface TestedDriver {
  readonly name: 'local' | 's3';
  readonly env: TestEnv | undefined;
  readonly publicBase: string;
}

export const DRIVERS: readonly TestedDriver[] = [
  { name: 'local', env: {}, publicBase: '/media' },
  { name: 's3', env: S3_ENV, publicBase: 'https://files.example.test' },
];

function s3Client(env: TestEnv): S3Client {
  return new S3Client({
    region: env.S3_REGION ?? '',
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
    },
    ...(env.S3_ENDPOINT && { endpoint: env.S3_ENDPOINT, forcePathStyle: true }),
  });
}

export async function prepareStore(driver: TestedDriver): Promise<void> {
  if (driver.name !== 's3' || !driver.env) return;
  const client = s3Client(driver.env);
  const bucket = { Bucket: driver.env.S3_BUCKET };
  try {
    await client.send(new HeadBucketCommand(bucket)).catch(async () => {
      await client.send(new CreateBucketCommand(bucket));
    });
  } finally {
    client.destroy();
  }
}

export async function describeS3Object(
  driver: TestedDriver,
  key: string,
): Promise<HeadObjectCommandOutput> {
  const env = driver.env ?? {};
  const client = s3Client(env);
  try {
    return await client.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  } finally {
    client.destroy();
  }
}

export function filesOf(api: TestApp) {
  const { disk, publicBase } = api.app.get<StorageDriver>(STORAGE_DRIVER);
  return {
    read: async (key: string) => Buffer.from(await disk.getBytes(key)),
    exists: (key: string) => disk.exists(key),
    keyOf: ({ url }: { readonly url: string }) => url.slice(`${publicBase}/`.length),
  };
}
