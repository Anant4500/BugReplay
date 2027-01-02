import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@bugreplay/db';
import {
  MAX_OWNED_PROJECTS,
  type Project,
  type ProjectChanges,
  type ProjectSummary,
} from '@bugreplay/shared';
import { AppError } from '../../lib/app-error.ts';
import type { QueueDeletion } from '../../lib/cleanup-queue.ts';
import { isUuid } from '../../lib/is-uuid.ts';
import { isUniqueViolation } from '../../lib/unique-violation.ts';
import type { ProjectAccess } from './project-access.ts';

const newPublicKey = () => `pk_${randomBytes(18).toString('base64url')}`;

export type ProjectsService = ReturnType<typeof createProjectsService>;

export function createProjectsService(
  prisma: PrismaClient,
  access: ProjectAccess,
  queueDeletion: QueueDeletion,
) {
  /** Reads a project for one member. Not being a member gives the same answer as no project. */
  async function getProject(userId: string, projectId: string): Promise<Project> {
    const role = await access.requireMember(userId, projectId);
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        name: true,
        publicKey: true,
        allowedOrigins: true,
        members: {
          select: { role: true, emailAlerts: true, user: { select: { id: true, email: true } } },
          // The enum lists the owner first.
          orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!project) throw new AppError('not_found', 'Project not found');
    return {
      ...project,
      role,
      emailAlerts: project.members.some(
        ({ user, emailAlerts }) => user.id === userId && emailAlerts,
      ),
      members: project.members.map(({ role, user }) => ({
        userId: user.id,
        email: user.email,
        role,
      })),
    };
  }

  return {
    getProject,

    async listProjects(userId: string): Promise<ProjectSummary[]> {
      const memberships = await prisma.member.findMany({
        where: { userId, project: { deletedAt: null } },
        select: { role: true, project: { select: { id: true, name: true } } },
        orderBy: { project: { createdAt: 'desc' } },
      });
      return memberships.map(({ role, project }) => ({ ...project, role }));
    },

    async createProject(userId: string, name: string): Promise<Project> {
      const id = await prisma.$transaction(async (tx) => {
        // Locks the user's row, so two requests at once cannot both pass the limit check.
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        const owned = await tx.member.count({
          where: { userId, role: 'owner', project: { deletedAt: null } },
        });
        if (owned >= MAX_OWNED_PROJECTS) {
          throw new AppError('project_limit', `You can own at most ${MAX_OWNED_PROJECTS} projects`);
        }
        const project = await tx.project.create({
          data: {
            name,
            publicKey: newPublicKey(),
            members: { create: { userId, role: 'owner', emailAlerts: true } },
          },
          select: { id: true },
        });
        return project.id;
      });
      return getProject(userId, id);
    },

    async updateProject(
      userId: string,
      projectId: string,
      { name, allowedOrigins }: ProjectChanges,
    ): Promise<Project> {
      await access.requireOwner(userId, projectId);
      await prisma.project.update({
        where: { id: projectId },
        data: {
          ...(name !== undefined && { name }),
          ...(allowedOrigins !== undefined && { allowedOrigins }),
        },
      });
      return getProject(userId, projectId);
    },

    /** Hides the project from everyone at once. The worker then removes it with all recordings. */
    async deleteProject(userId: string, projectId: string): Promise<void> {
      await access.requireOwner(userId, projectId);
      await prisma.project.updateMany({
        where: { id: projectId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      await queueDeletion({ kind: 'project', id: projectId });
    },

    /** Everyone decides only for themselves. */
    async setEmailAlerts(userId: string, projectId: string, enabled: boolean): Promise<Project> {
      await access.requireMember(userId, projectId);
      await prisma.member.updateMany({
        where: { projectId, userId },
        data: { emailAlerts: enabled },
      });
      return getProject(userId, projectId);
    },

    /** The old key stops working at once, because only one key is stored. */
    async rotateKey(userId: string, projectId: string): Promise<Project> {
      await access.requireOwner(userId, projectId);
      await prisma.project.update({
        where: { id: projectId },
        data: { publicKey: newPublicKey() },
      });
      return getProject(userId, projectId);
    },

    async addMember(userId: string, projectId: string, email: string): Promise<Project> {
      await access.requireOwner(userId, projectId);
      const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (!user) {
        const message = 'No account uses this email. Ask them to register first';
        throw new AppError('user_not_found', message, { email: message });
      }
      try {
        await prisma.member.create({ data: { projectId, userId: user.id, role: 'member' } });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const message = 'This person is already in the project';
        throw new AppError('already_member', message, { email: message });
      }
      return getProject(userId, projectId);
    },

    /** The owner can remove members, and members can remove themselves. */
    async removeMember(userId: string, projectId: string, targetId: string): Promise<void> {
      if (targetId === userId) await access.requireMember(userId, projectId);
      else await access.requireOwner(userId, projectId);

      const target = isUuid(targetId)
        ? await prisma.member.findUnique({
            where: { projectId_userId: { projectId, userId: targetId } },
            select: { role: true },
          })
        : null;
      if (!target) throw new AppError('not_found', 'Member not found');
      if (target.role === 'owner') {
        throw new AppError('cannot_remove_owner', 'The owner cannot leave the project');
      }
      await prisma.member.deleteMany({ where: { projectId, userId: targetId, role: 'member' } });
    },
  };
}
