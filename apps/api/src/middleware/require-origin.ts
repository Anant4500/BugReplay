import type { RequestHandler } from 'express';
import { AppError } from '../lib/app-error.ts';

/**
 * Browsers attach cookies by themselves, so another website could trigger these requests. Browsers
 * also send an Origin header with every POST, and page scripts cannot change it.
 */
export function requireOrigin(allowedOrigin: string): RequestHandler {
  return (req, _res, next) => {
    if (req.get('origin') !== allowedOrigin) {
      throw new AppError('wrong_origin', 'This request is not allowed from here');
    }
    next();
  };
}
