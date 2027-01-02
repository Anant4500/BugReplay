import { hashLinkToken, type PrismaClient } from '@bugreplay/db';
import type { PasswordChange, PasswordReset } from '@bugreplay/shared';
import bcrypt from 'bcrypt';
import { AppError } from '../../lib/app-error.ts';
import type { QueuePasswordEmail } from '../../lib/password-queue.ts';
import type { AuthService, Login } from './auth.service.ts';

interface PasswordServiceOptions {
  prisma: PrismaClient;
  auth: AuthService;
  bcryptCost: number;
  queuePasswordEmail: QueuePasswordEmail;
}

export type PasswordService = ReturnType<typeof createPasswordService>;

export function createPasswordService(options: PasswordServiceOptions) {
  const { prisma, auth, bcryptCost, queuePasswordEmail } = options;

  return {
    /** For someone who is logged in. Every other device must log in again. */
    async change(userId: string, { currentPassword, newPassword }: PasswordChange): Promise<Login> {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw new AppError('not_authenticated', 'Please log in');
      if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
        const message = 'This is not your current password';
        throw new AppError('wrong_password', message, { currentPassword: message });
      }
      const passwordHash = await bcrypt.hash(newPassword, bcryptCost);
      await prisma.$transaction([
        prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
        prisma.refreshToken.deleteMany({ where: { userId } }),
        prisma.passwordLink.deleteMany({ where: { userId } }),
      ]);
      return auth.startLogin({ id: user.id, email: user.email });
    },

    /** Always the same, so nobody learns whether an email has an account. */
    async forgot(email: string): Promise<void> {
      await queuePasswordEmail({ email });
    },

    /** For someone with a one-time link. */
    async reset({ token, password }: PasswordReset): Promise<Login> {
      const noLonger = () =>
        new AppError('link_expired', 'This link no longer works. Ask for a new one');
      const link = { tokenHash: hashLinkToken(token), expiresAt: { gt: new Date() } };
      // Checked first, because a password hash costs much more than this query.
      const found = await prisma.passwordLink.findUnique({
        where: link,
        select: { user: { select: { id: true, email: true } } },
      });
      if (!found) throw noLonger();
      const { user } = found;

      const passwordHash = await bcrypt.hash(password, bcryptCost);
      await prisma.$transaction(async (tx) => {
        // Of two requests at the same moment, only one removes the row and wins.
        const { count } = await tx.passwordLink.deleteMany({ where: link });
        if (count === 0) throw noLonger();
        await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
        // Whoever knew the old password is logged out everywhere.
        await tx.refreshToken.deleteMany({ where: { userId: user.id } });
      });
      return auth.startLogin(user);
    },
  };
}
