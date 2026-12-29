import type { PrismaClient } from '@bugreplay/db';
import type { Role } from '@bugreplay/shared';
import { z } from 'zod';
import { AppError } from '../../lib/app-error.ts';
import { hashShareToken } from '../share/share-token.ts';

export type ProjectAccess = ReturnType<typeof createProjectAccess>;

/**
 * The one place that decides who may use a project. Every query for a project's data must go
 * through it first. It reads the database each time, so a removed member loses access at once.
 */
export function createProjectAccess(prisma: PrismaClient) {
  async function requireMember(userId: string, projectId: string): Promise<Role> {
    const member = z.uuid().safeParse(projectId).success
      ? await prisma.member.findUnique({
          where: { projectId_userId: { projectId, userId }, project: { deletedAt: null } },
          select: { role: true },
        })
      : null;
    // The same answer whether the project is missing or private, so ids cannot be tested.
    if (!member) throw new AppError('not_found', 'Project not found');
    return member.role;
  }

  return {
    requireMember,
    /** For recordings that are opened by their own id. Returns the id of their project. */
    async requireSessionMember(userId: string, sessionId: string): Promise<string> {
      const session = z.uuid().safeParse(sessionId).success
        ? await prisma.session.findFirst({
            where: {
              id: sessionId,
              deletedAt: null,
              project: { deletedAt: null, members: { some: { userId } } },
            },
            select: { projectId: true },
          })
        : null;
      if (!session) throw new AppError('not_found', 'Recording not found');
      return session.projectId;
    },
    /** For people without an account. The secret of a link opens exactly one recording. */
    async requireShare(token: string): Promise<{ sessionId: string; expiresAt: Date }> {
      const share = await prisma.share.findUnique({
        where: {
          tokenHash: hashShareToken(token),
          session: { deletedAt: null, project: { deletedAt: null } },
        },
        select: { sessionId: true, expiresAt: true },
      });
      // The same answer for every reason, so nobody learns that a link existed.
      if (!share || share.expiresAt <= new Date()) {
        throw new AppError('not_found', 'This link no longer works');
      }
      return share;
    },
    /**
     * For visitors of the demo shop, who have no account. Only recordings of that one project can be
     * opened this way. Their links belong to the owner of the project.
     */
    async requireDemoSession(
      sessionId: string,
      demoProjectKey: string | undefined,
    ): Promise<{ projectId: string; ownerId: string }> {
      const session = demoProjectKey
        ? await prisma.session.findFirst({
            where: {
              id: sessionId,
              deletedAt: null,
              project: { publicKey: demoProjectKey, deletedAt: null },
            },
            select: {
              projectId: true,
              project: {
                select: { members: { where: { role: 'owner' }, select: { userId: true } } },
              },
            },
          })
        : null;
      const owner = session?.project.members[0];
      if (!session || !owner) throw new AppError('not_found', 'Recording not found');
      return { projectId: session.projectId, ownerId: owner.userId };
    },
    /** For errors that are opened by their own id. */
    async requireErrorMember(userId: string, errorId: string): Promise<void> {
      const group = z.uuid().safeParse(errorId).success
        ? await prisma.errorGroup.findFirst({
            where: { id: errorId, project: { deletedAt: null, members: { some: { userId } } } },
            select: { id: true },
          })
        : null;
      if (!group) throw new AppError('not_found', 'Error not found');
    },
    async requireOwner(userId: string, projectId: string): Promise<void> {
      const role = await requireMember(userId, projectId);
      if (role !== 'owner') {
        throw new AppError('owner_only', 'Only the project owner can do this');
      }
    },
  };
}
