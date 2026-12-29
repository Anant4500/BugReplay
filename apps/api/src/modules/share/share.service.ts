import type { PrismaClient } from '@bugreplay/db';
import {
  daysAfter,
  RECORDING_DAYS,
  type ChunkList,
  type NewShare,
  type ShareDays,
  type SharedRecording,
} from '@bugreplay/shared';
import type { ProjectAccess } from '../projects/project-access.ts';
import type { RecordingReader } from '../sessions/recording-reader.ts';
import { hashShareToken, newShareToken } from './share-token.ts';

export type ShareService = ReturnType<typeof createShareService>;

export function createShareService(
  prisma: PrismaClient,
  access: ProjectAccess,
  reader: RecordingReader,
  demoProjectKey?: string,
) {
  /** A recording has one link at most. A new one replaces the old one, which stops at once. */
  async function saveShare(
    {
      projectId,
      sessionId,
      createdById,
    }: Record<'projectId' | 'sessionId' | 'createdById', string>,
    days: ShareDays,
  ): Promise<NewShare> {
    const token = newShareToken();
    const { startedAt } = await reader.getDetails(sessionId);
    // A link cannot work longer than its recording is kept.
    const recordingEnd = daysAfter(new Date(startedAt), RECORDING_DAYS);
    const chosenEnd = daysAfter(new Date(), days);
    const expiresAt = chosenEnd < recordingEnd ? chosenEnd : recordingEnd;
    const share = {
      projectId,
      createdById,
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
  }

  return {
    async createShare(userId: string, sessionId: string, days: ShareDays): Promise<NewShare> {
      const projectId = await access.requireSessionMember(userId, sessionId);
      return saveShare({ projectId, sessionId, createdById: userId }, days);
    },

    /** For visitors of the demo shop. Whoever knows the id of a visit there may watch it. */
    async createDemoShare(sessionId: string): Promise<NewShare> {
      const { projectId, ownerId } = await access.requireDemoSession(sessionId, demoProjectKey);
      return saveShare({ projectId, sessionId, createdById: ownerId }, 1);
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
