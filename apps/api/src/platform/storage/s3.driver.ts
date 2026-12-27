import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Disk } from 'flydrive';
import { S3Driver } from 'flydrive/drivers/s3';
import type { StorageConfig } from '../config/config.js';
import type { StorageDriver } from './storage.driver.js';

const CONNECT_WITHIN_MS = 5000;
const ANSWER_WITHIN_MS = 30_000;

/**
 * Who may read an object is set once, on the bucket: R2 has no object permissions and S3
 * switches them off for new buckets.
 */
export function s3Driver(config: Extract<StorageConfig, { driver: 's3' }>): StorageDriver {
  const client = new S3Client({
    region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    requestHandler: { connectionTimeout: CONNECT_WITHIN_MS, requestTimeout: ANSWER_WITHIN_MS },
    // A service other than Amazon's is addressed as `<endpoint>/<bucket>/<key>`.
    // All of them accept that form; `<bucket>.<endpoint>` needs a DNS entry per bucket.
    ...(config.endpoint !== undefined && { endpoint: config.endpoint, forcePathStyle: true }),
  });
  return {
    disk: new Disk(
      new S3Driver({ client, bucket: config.bucket, visibility: 'public', supportsACL: false }),
    ),
    publicBase: config.publicUrl,
    check: async () => {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
      } catch (error) {
        throw new Error(describeRefusal(error), { cause: error });
      }
    },
    close: () => {
      client.destroy();
    },
  };
}

/**
 * The answer has no body, so the client's own error says "Unknown"; the status tells an
 * operator what to fix.
 */
function describeRefusal(error: unknown): string {
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
  switch (status) {
    case undefined:
      return 'The storage service could not be reached';
    case 403:
      return 'The storage service refused the key, or the key may not list the bucket (403)';
    case 404:
      return 'The storage service has no such bucket (404)';
    default:
      return `The storage service answered ${status}`;
  }
}
