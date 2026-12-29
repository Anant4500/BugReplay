import {
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutBucketLifecycleConfigurationCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { StorageEnv } from './env.ts';

export type Storage = ReturnType<typeof createStorage>;
/** The part that recordings need, so tests can replace it. */
export type ChunkStorage = Pick<Storage, 'putOnce' | 'signedDownloadUrl'>;

export interface StoredFile {
  key: string;
  lastModified: Date;
}

const hasStatus = (error: unknown, status: number) =>
  error instanceof S3ServiceException && error.$metadata.httpStatusCode === status;

export function createStorage(env: StorageEnv) {
  const Bucket = env.S3_BUCKET;
  const connect = (endpoint: string | undefined) =>
    new S3Client({
      region: env.S3_REGION,
      // The SDK in the browser waits 20 seconds for our answer, so S3 gets less than that.
      maxAttempts: 2,
      requestHandler: { connectionTimeout: 2000, requestTimeout: 6000 },
      // Local servers use http://host/bucket instead of AWS's http://bucket.host.
      ...(endpoint && { endpoint, forcePathStyle: true }),
      // With no keys, the AWS SDK finds credentials itself, such as an attached role.
      ...(env.S3_ACCESS_KEY_ID &&
        env.S3_SECRET_ACCESS_KEY && {
          credentials: {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          },
        }),
    });
  const client = connect(env.S3_ENDPOINT);
  // A signature is only valid for the address that it was made for.
  const publicClient = env.S3_PUBLIC_ENDPOINT ? connect(env.S3_PUBLIC_ENDPOINT) : client;

  /** Lists files in groups of up to 1,000, as S3 delivers them. */
  async function* listFiles(prefix: string): AsyncGenerator<StoredFile[]> {
    let ContinuationToken: string | undefined;
    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket,
          Prefix: prefix,
          ...(ContinuationToken && { ContinuationToken }),
        }),
      );
      yield (page.Contents ?? []).flatMap(({ Key, LastModified }) =>
        Key && LastModified ? [{ key: Key, lastModified: LastModified }] : [],
      );
      ContinuationToken = page.NextContinuationToken;
    } while (ContinuationToken);
  }

  /** Removes up to 1,000 files with one request. Files that are already gone are no problem. */
  async function removeFiles(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    const { Errors } = await client.send(
      new DeleteObjectsCommand({
        Bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    // S3 answers "200 OK" even if it could not remove some of the files.
    if (Errors && Errors.length > 0) throw new Error(`${Errors.length} files were not removed`);
  }

  return {
    listFiles,
    removeFiles,
    /** Removes every file of a folder. */
    async removeAll(prefix: string): Promise<void> {
      // An empty text would mean every file, and "projects/1" would also match "projects/12".
      if (!/^projects\/.+\/$/.test(prefix)) throw new Error('This is not the folder of a project');
      for await (const files of listFiles(prefix)) await removeFiles(files.map(({ key }) => key));
    },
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
      return getSignedUrl(publicClient, new GetObjectCommand({ Bucket, Key: key }), {
        expiresIn: expiresInSeconds,
      });
    },
    /**
     * Creates the bucket if needed, lets the dashboard read signed URLs, and tells the storage to delete old
     * recordings itself. Our own cleanup deletes them earlier, so this rule matters only if that fails.
     */
    async prepareBucket(webOrigin: string, deleteAfterDays: number) {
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
      await client.send(
        new PutBucketLifecycleConfigurationCommand({
          Bucket,
          LifecycleConfiguration: {
            Rules: [
              {
                ID: 'old-recordings',
                Status: 'Enabled',
                Filter: { Prefix: 'projects/' },
                Expiration: { Days: deleteAfterDays },
              },
            ],
          },
        }),
      );
    },
    close() {
      client.destroy();
      publicClient.destroy();
    },
  };
}
