import { errorQuerySchema, updateErrorSchema } from '@bugreplay/shared';
import express, { Router } from 'express';
import { parseInput } from '../../lib/parse-input.ts';
import { currentUserId, requireAuth } from '../../middleware/require-auth.ts';
import type { AccessTokens } from '../auth/access-token.ts';
import type { ErrorsService } from './errors.service.ts';

/** Mounted at /api, because errors are listed by project and opened by their own id. */
export function errorsRouter(service: ErrorsService, accessTokens: AccessTokens): Router {
  const router = Router();
  const auth = requireAuth(accessTokens);

  router.get('/projects/:id/errors', auth, async (req, res) => {
    const query = parseInput(errorQuerySchema, req.query);
    res.set('Cache-Control', 'no-store');
    res.json(await service.listErrors(currentUserId(req), String(req.params.id), query));
  });

  router.get('/errors/:id', auth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await service.getError(currentUserId(req), String(req.params.id)));
  });

  router.patch('/errors/:id', auth, express.json({ limit: '1kb' }), async (req, res) => {
    const { status } = parseInput(updateErrorSchema, req.body);
    res.set('Cache-Control', 'no-store');
    res.json(await service.setStatus(currentUserId(req), String(req.params.id), status));
  });

  return router;
}
