import jwt from 'jsonwebtoken';
import { z } from 'zod';

export const ACCESS_TOKEN_MINUTES = 15;

const ALGORITHM = 'HS256';
const ISSUER = 'bugreplay';
const AUDIENCE = 'bugreplay-dashboard';
const payloadSchema = z.object({ sub: z.uuid() });

export type AccessTokens = ReturnType<typeof createAccessTokens>;

export function createAccessTokens(secret: string) {
  return {
    sign(userId: string): string {
      return jwt.sign({}, secret, {
        algorithm: ALGORITHM,
        subject: userId,
        issuer: ISSUER,
        audience: AUDIENCE,
        expiresIn: ACCESS_TOKEN_MINUTES * 60,
      });
    },

    /** Returns the user id, or null if the token is expired, changed or not ours. */
    verify(token: string): string | null {
      try {
        // Naming the algorithm stops a token from choosing its own, such as "none".
        const payload = jwt.verify(token, secret, {
          algorithms: [ALGORITHM],
          issuer: ISSUER,
          audience: AUDIENCE,
        });
        return payloadSchema.parse(payload).sub;
      } catch {
        return null;
      }
    },
  };
}
