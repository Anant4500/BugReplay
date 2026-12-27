import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ApiEnv } from '../env.ts';

export type Storage = ReturnType<typeof createStorage>;

export function createStorage(env: ApiEnv) {
  const Bucket = env.S3_BUCKET;
  const client = new S3Client({
    region: env.S3_REGION,
    // Local servers use http://host/bucket instead of AWS's http://bucket.host.
    ...(env.S3_ENDPOINT && { endpoint: env.S3_ENDPOINT, forcePathStyle: true }),
    // With no keys, the AWS SDK finds credentials itself, such as an attached role.
    ...(env.S3_ACCESS_KEY_ID &&
      env.S3_SECRET_ACCESS_KEY && {
        credentials: {
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        },
      }),
  });

  return {
    async ping() {
      await client.send(new HeadBucketCommand({ Bucket }));
    },
    async put(key: string, body: Uint8Array, contentType: string) {
      await client.send(
        new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }),
      );
    },
    async remove(key: string) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    signedDownloadUrl(key: string, expiresInSeconds: number) {
      return getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
        expiresIn: expiresInSeconds,
      });
    },
    /** Creates the bucket if needed and lets the dashboard read signed URLs. Local use only. */
    async prepareBucket(webOrigin: string) {
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
      } catch (error) {
        const missing =
          error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;
        if (!missing) throw error;
        await client.send(new CreateBucketCommand({ Bucket }));
      }
      await client.send(
        new PutBucketCorsCommand({
          Bucket,
          CORSConfiguration: {
            CORSRules: [{ AllowedOrigins: [webOrigin], AllowedMethods: ['GET'] }],
          },
        }),
      );
    },
    close() {
      client.destroy();
    },
  };
}
