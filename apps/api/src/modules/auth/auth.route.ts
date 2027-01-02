import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '@bugreplay/shared';
import cookieParser from 'cookie-parser';
import express, { Router, type CookieOptions, type Request, type Response } from 'express';
import { AppError } from '../../lib/app-error.ts';
import { parseInput } from '../../lib/parse-input.ts';
import { createAuthLimiters, type LimiterStore } from '../../middleware/rate-limit.ts';
import { currentUserId, requireAuth } from '../../middleware/require-auth.ts';
import { requireOrigin } from '../../middleware/require-origin.ts';
import type { AccessTokens } from './access-token.ts';
import type { AuthService, Login } from './auth.service.ts';
import type { PasswordService } from './password.service.ts';
import { REFRESH_TOKEN_DAYS } from './refresh-token.ts';

export const REFRESH_COOKIE = 'bugreplay_refresh';

const cookieOptions: CookieOptions = {
  httpOnly: true,
  // Chrome and Firefox also accept this on http://localhost.
  secure: true,
  sameSite: 'strict',
  // Only the auth routes ever receive the cookie.
  path: '/api/auth',
};

interface AuthRouterOptions {
  webOrigin: string;
  service: AuthService;
  passwords: PasswordService;
  accessTokens: AccessTokens;
  limiterStore: LimiterStore;
}

function sendLogin(res: Response, status: number, login: Login): void {
  res.cookie(REFRESH_COOKIE, login.refreshToken, {
    ...cookieOptions,
    maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60_000,
  });
  res.status(status).json(login.response);
}

function readRefreshCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown>)[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

export function authRouter(options: AuthRouterOptions): Router {
  const { webOrigin, service, passwords, accessTokens, limiterStore } = options;
  const limits = createAuthLimiters(limiterStore);
  const router = Router();

  router.get('/me', requireAuth(accessTokens), async (req, res) => {
    res.json(await service.getUser(currentUserId(req)));
  });

  // Everything below changes the login cookie.
  router.use(requireOrigin(webOrigin), express.json({ limit: '10kb' }), cookieParser());

  router.post('/register', limits.register, async (req, res) => {
    sendLogin(res, 201, await service.register(parseInput(registerSchema, req.body)));
  });

  router.post('/login', ...limits.login, async (req, res) => {
    sendLogin(res, 200, await service.login(parseInput(loginSchema, req.body)));
  });

  router.post(
    '/password',
    requireAuth(accessTokens),
    limits.changePassword,
    async (req: Request, res: Response) => {
      const change = parseInput(changePasswordSchema, req.body);
      sendLogin(res, 200, await passwords.change(currentUserId(req), change));
    },
  );

  router.post('/password/forgot', ...limits.forgotPassword, async (req, res) => {
    await passwords.forgot(parseInput(forgotPasswordSchema, req.body).email);
    res.status(202).end();
  });

  router.post('/password/reset', limits.resetPassword, async (req, res) => {
    sendLogin(res, 200, await passwords.reset(parseInput(resetPasswordSchema, req.body)));
  });

  router.post('/refresh', limits.refresh, async (req, res) => {
    const token = readRefreshCookie(req);
    if (!token) throw new AppError('not_authenticated', 'Please log in');
    try {
      sendLogin(res, 200, await service.refresh(token));
    } catch (error) {
      // Only a rejected token clears the cookie. A database problem must not log anyone out.
      if (error instanceof AppError) res.clearCookie(REFRESH_COOKIE, cookieOptions);
      throw error;
    }
  });

  router.post('/logout', async (req, res) => {
    const token = readRefreshCookie(req);
    if (token) await service.logout(token);
    res.clearCookie(REFRESH_COOKIE, cookieOptions).status(204).end();
  });

  return router;
}
