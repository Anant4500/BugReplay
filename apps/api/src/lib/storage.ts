import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ApiEnv } from '../env.ts';

export type Storage = ReturnType<typeof createStorage>;
/** The part that recordings need, so tests can replace it. */
export type ChunkStorage = Pick<Storage, 'putOnce' | 'signedDownloadUrl'>;

const hasStatus = (error: unknown, status: number) =>
  error instanceof S3ServiceException && error.$metadata.httpStatusCode === status;

export function createStorage(env: ApiEnv) {
  const Bucket = env.S3_BUCKET;
  const client = new S3Client({
    region: env.S3_REGION,
    // The SDK in the browser waits 20 seconds for our answer, so S3 gets less than that.
    maxAttempts: 2,
    requestHandler: { connectionTimeout: 2000, requestTimeout: 6000 },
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
    /**
     * Stores a file only if the key is new, and returns the size of the stored file. S3 itself makes
     * the decision, so of two uploads at the same moment only one is kept.
     */
    async putOnce(key: string, body: Uint8Array, contentType: string): Promise<number> {
      try {
        await client.send(
          new PutObjectCommand({
            Bucket,
            Key: key,
            Body: body,
            ContentType: contentType,
            IfNoneMatch: '*',
          }),
        );
        return body.length;
      } catch (error) {
        if (!hasStatus(error, 412)) throw error;
        const stored = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return stored.ContentLength ?? body.length;
      }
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
        if (!hasStatus(error, 404)) throw error;
        await client.send(new CreateBucketCommand({ Bucket })).catch((createError: unknown) => {
          // 409: someone else created it a moment ago, for example another test file.
          if (!hasStatus(createError, 409)) throw createError;
        });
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
