import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from './generated/client.ts';

const HOUR = 60 * 60_000;
/** For someone who asked for it just now. */
export const RESET_LINK_MS = HOUR;
/** For someone who was invited and may read it tomorrow. */
export const INVITE_LINK_MS = 48 * HOUR;

/** A fast hash is enough: unlike a password, 32 random bytes cannot be guessed. */
export const hashLinkToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** Makes a link that lets this person choose a password once, and returns its secret. */
export async function createPasswordLink(
  prisma: PrismaClient,
  userId: string,
  validMs: number,
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const link = { tokenHash: hashLinkToken(token), expiresAt: new Date(Date.now() + validMs) };
  await prisma.passwordLink.upsert({
    where: { userId },
    create: { userId, ...link },
    update: { ...link, createdAt: new Date() },
  });
  return token;
}

/** The secret stands after the "#". Browsers never send that part to a server, so no log contains it. */
export const passwordLinkUrl = (dashboardUrl: string, token: string): string =>
  `${dashboardUrl}/new-password#${token}`;
