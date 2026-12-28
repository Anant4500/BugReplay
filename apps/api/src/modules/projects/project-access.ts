import type { PrismaClient } from '@bugreplay/db';
import type { Role } from '@bugreplay/shared';
import { z } from 'zod';
import { AppError } from '../../lib/app-error.ts';

export type ProjectAccess = ReturnType<typeof createProjectAccess>;

/**
 * The one place that decides who may use a project. Every query for a project's data must go
 * through it first. It reads the database each time, so a removed member loses access at once.
 */
export function createProjectAccess(prisma: PrismaClient) {
  async function requireMember(userId: string, projectId: string): Promise<Role> {
    const member = z.uuid().safeParse(projectId).success
      ? await prisma.member.findUnique({
          where: { projectId_userId: { projectId, userId } },
          select: { role: true },
        })
      : null;
    // The same answer whether the project is missing or private, so ids cannot be tested.
    if (!member) throw new AppError('not_found', 'Project not found');
    return member.role;
  }

  return {
    requireMember,
    /** For recordings that are opened by their own id. */
    async requireSessionMember(userId: string, sessionId: string): Promise<void> {
      const session = z.uuid().safeParse(sessionId).success
        ? await prisma.session.findFirst({
            where: { id: sessionId, project: { members: { some: { userId } } } },
            select: { id: true },
          })
        : null;
      if (!session) throw new AppError('not_found', 'Recording not found');
    },
    /** For errors that are opened by their own id. */
    async requireErrorMember(userId: string, errorId: string): Promise<void> {
      const group = z.uuid().safeParse(errorId).success
        ? await prisma.errorGroup.findFirst({
            where: { id: errorId, project: { members: { some: { userId } } } },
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
