import type { PrismaClient } from '@bugreplay/db';
import type { ChunkList, NewShare, ShareDays, SharedRecording } from '@bugreplay/shared';
import type { ProjectAccess } from '../projects/project-access.ts';
import type { RecordingReader } from '../sessions/recording-reader.ts';
import { hashShareToken, newShareToken } from './share-token.ts';

export type ShareService = ReturnType<typeof createShareService>;

export function createShareService(
  prisma: PrismaClient,
  access: ProjectAccess,
  reader: RecordingReader,
) {
  return {
    /** A recording has one link at most. A new one replaces the old one, which stops at once. */
    async createShare(userId: string, sessionId: string, days: ShareDays): Promise<NewShare> {
      const projectId = await access.requireSessionMember(userId, sessionId);
      const token = newShareToken();
      const expiresAt = new Date(Date.now() + days * 24 * 60 * 60_000);
      const share = {
        projectId,
        createdById: userId,
        tokenHash: hashShareToken(token),
        createdAt: new Date(),
        expiresAt,
      };
      await prisma.share.upsert({
        where: { sessionId },
        create: { sessionId, ...share },
        update: share,
      });
      return { token, expiresAt: expiresAt.toISOString() };
    },

    async stopShare(userId: string, sessionId: string): Promise<void> {
      await access.requireSessionMember(userId, sessionId);
      await prisma.share.deleteMany({ where: { sessionId } });
    },

    /** For anyone with the link. Only fields that are safe for people outside the project. */
    async getShared(token: string): Promise<SharedRecording> {
      const { sessionId, expiresAt } = await access.requireShare(token);
      const { startedAt, lastSeenAt, startUrl, browser } = await reader.getDetails(sessionId);
      return { startedAt, lastSeenAt, startUrl, browser, expiresAt: expiresAt.toISOString() };
    },

    async listSharedChunks(token: string, after?: number): Promise<ChunkList> {
      const { sessionId } = await access.requireShare(token);
      return reader.listChunks(sessionId, after);
    },
  };
}
