import type { PrismaClient } from '@bugreplay/db';

interface DemoSettings {
  publicKey: string;
  /** Where the shop runs. Only this website may send recordings. */
  shopUrl: string;
  /** Someone who already has an account. */
  email: string;
}

/** Creates the project of the demo shop, or adapts it. Safe to run again. */
export async function setUpDemo(
  prisma: PrismaClient,
  { publicKey, shopUrl, email }: DemoSettings,
): Promise<'owner' | 'member'> {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error('No account uses this email. Create one in the dashboard first.');
  const allowedOrigins = [new URL(shopUrl).origin];

  return prisma.$transaction(async (tx) => {
    const project = await tx.project.upsert({
      where: { publicKey },
      create: { name: 'Demo shop', publicKey, allowedOrigins },
      update: { allowedOrigins, deletedAt: null },
      select: { id: true, members: { select: { userId: true, role: true } } },
    });
    const known = project.members.find(({ userId }) => userId === user.id);
    if (known) return known.role;
    // The first person owns the project, because nobody else could delete its recordings.
    const role = project.members.length === 0 ? 'owner' : 'member';
    await tx.member.create({ data: { projectId: project.id, userId: user.id, role } });
    return role;
  });
}
