import { randomUUID } from 'node:crypto';
import { createPasswordLink, INVITE_LINK_MS, type PrismaClient } from '@bugreplay/db';
import bcrypt from 'bcrypt';

/**
 * Creates an account if the email has none, and returns the secret of a link that sets its password. Until
 * then nobody can log in: the first password is random and is not saved anywhere.
 */
export async function invite(
  prisma: PrismaClient,
  email: string,
  bcryptCost = 12,
): Promise<{ token: string; isNew: boolean }> {
  const known = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const user =
    known ??
    (await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(randomUUID(), bcryptCost) },
      select: { id: true },
    }));
  return { token: await createPasswordLink(prisma, user.id, INVITE_LINK_MS), isNew: !known };
}
