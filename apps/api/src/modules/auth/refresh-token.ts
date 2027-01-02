import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@bugreplay/db';
import { isUuid } from '../../lib/is-uuid.ts';

export const REFRESH_TOKEN_DAYS = 7;

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');
const newExpiry = () => new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60_000);

/** The cookie holds "<login id>.<secret>". The id finds the row, and the secret proves it. */
function parseToken(token: string): { id: string; secret: string } | null {
  const [id, secret, ...rest] = token.split('.');
  if (!id || !isUuid(id) || !secret || rest.length > 0) return null;
  return { id, secret };
}

export type RefreshTokens = ReturnType<typeof createRefreshTokens>;

export function createRefreshTokens(prisma: PrismaClient) {
  return {
    /** Starts a new login and returns its first token. */
    async issue(userId: string): Promise<string> {
      // A fast hash is enough here: unlike a password, 32 random bytes cannot be guessed.
      const secret = randomBytes(32).toString('base64url');
      const { id } = await prisma.refreshToken.create({
        data: { userId, tokenHash: hash(secret), expiresAt: newExpiry() },
        select: { id: true },
      });
      return `${id}.${secret}`;
    },

    /**
     * Swaps a token for a new one. The check and the change are one UPDATE, so if the same token
     * arrives twice at once, only one request can win. A token that no longer matches was used
     * before and may be stolen, so the whole login ends.
     */
    async rotate(token: string): Promise<{ userId: string; token: string } | null> {
      const parsed = parseToken(token);
      if (!parsed) return null;

      const secret = randomBytes(32).toString('base64url');
      const [row] = await prisma.refreshToken.updateManyAndReturn({
        where: {
          id: parsed.id,
          tokenHash: hash(parsed.secret),
          expiresAt: { gt: new Date() },
        },
        data: { tokenHash: hash(secret), expiresAt: newExpiry() },
        select: { userId: true },
      });
      if (row) return { userId: row.userId, token: `${parsed.id}.${secret}` };

      await prisma.refreshToken.deleteMany({ where: { id: parsed.id } });
      return null;
    },

    /** Ends one login. The user's other devices stay logged in. */
    async revoke(token: string): Promise<void> {
      const parsed = parseToken(token);
      if (parsed) await prisma.refreshToken.deleteMany({ where: { id: parsed.id } });
    },
  };
}
