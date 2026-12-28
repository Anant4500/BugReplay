import type { Request, RequestHandler } from 'express';
import { AppError } from '../lib/app-error.ts';
import type { AccessTokens } from '../modules/auth/access-token.ts';

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
  }
}

const notAuthenticated = () => new AppError('not_authenticated', 'Please log in');

/** Accepts only a valid access token in the Authorization header, never the cookie. */
export function requireAuth(accessTokens: AccessTokens): RequestHandler {
  return (req, _res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '')?.[1];
    const userId = token && accessTokens.verify(token);
    if (!userId) throw notAuthenticated();
    req.userId = userId;
    next();
  };
}

/** The logged-in user's id. Throws if a route forgot to use requireAuth. */
export function currentUserId(req: Request): string {
  if (!req.userId) throw notAuthenticated();
  return req.userId;
}
