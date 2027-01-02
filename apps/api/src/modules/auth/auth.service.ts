import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@bugreplay/db';
import type { AuthResponse, Credentials, User } from '@bugreplay/shared';
import bcrypt from 'bcrypt';
import { AppError } from '../../lib/app-error.ts';
import { isUniqueViolation } from '../../lib/unique-violation.ts';
import type { AccessTokens } from './access-token.ts';
import { createRefreshTokens } from './refresh-token.ts';

interface AuthServiceOptions {
  prisma: PrismaClient;
  accessTokens: AccessTokens;
  /** Each step up doubles the time for one hash. */
  bcryptCost: number;
  isRegistrationOpen: boolean;
}

export interface Login {
  response: AuthResponse;
  refreshToken: string;
}

export type AuthService = ReturnType<typeof createAuthService>;

const userFields = { id: true, email: true } as const;

const notLoggedIn = () => new AppError('not_authenticated', 'Please log in');

export function createAuthService(options: AuthServiceOptions) {
  const { prisma, accessTokens, bcryptCost, isRegistrationOpen } = options;
  const refreshTokens = createRefreshTokens(prisma);
  // Compared when the email is unknown, so that answer takes as long as a wrong password.
  const dummyHash = bcrypt.hashSync(randomUUID(), bcryptCost);

  async function startLogin(user: User): Promise<Login> {
    const refreshToken = await refreshTokens.issue(user.id);
    return { response: { accessToken: accessTokens.sign(user.id), user }, refreshToken };
  }

  return {
    /** Only for someone who has just proved who they are. */
    startLogin,

    async register({ email, password }: Credentials): Promise<Login> {
      if (!isRegistrationOpen) {
        throw new AppError('registration_closed', 'New accounts are by invitation only');
      }
      const passwordHash = await bcrypt.hash(password, bcryptCost);
      let user: User;
      try {
        user = await prisma.user.create({ data: { email, passwordHash }, select: userFields });
      } catch (error) {
        // The unique index decides, so two registrations at the same moment cannot both win.
        if (!isUniqueViolation(error)) throw error;
        throw new AppError('email_taken', 'An account with this email already exists');
      }
      return startLogin(user);
    },

    async login({ email, password }: Credentials): Promise<Login> {
      const user = await prisma.user.findUnique({ where: { email } });
      const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
      if (!user || !matches) {
        throw new AppError('invalid_credentials', 'The email or password is wrong');
      }
      return startLogin({ id: user.id, email: user.email });
    },

    async refresh(token: string): Promise<Login> {
      const rotated = await refreshTokens.rotate(token);
      if (!rotated) throw notLoggedIn();
      const user = await this.getUser(rotated.userId);
      return {
        response: { accessToken: accessTokens.sign(user.id), user },
        refreshToken: rotated.token,
      };
    },

    async logout(token: string): Promise<void> {
      await refreshTokens.revoke(token);
    },

    async getUser(id: string): Promise<User> {
      const user = await prisma.user.findUnique({ where: { id }, select: userFields });
      // The account can be deleted while its access token is still valid.
      if (!user) throw notLoggedIn();
      return user;
    },
  };
}
