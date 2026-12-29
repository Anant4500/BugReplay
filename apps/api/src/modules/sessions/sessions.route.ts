import { chunkQuerySchema, sessionQuerySchema } from '@bugreplay/shared';
import { Router } from 'express';
import { parseInput } from '../../lib/parse-input.ts';
import { currentUserId, requireAuth } from '../../middleware/require-auth.ts';
import type { AccessTokens } from '../auth/access-token.ts';
import type { SessionsService } from './sessions.service.ts';

/** Mounted at /api, because recordings are listed by project and opened by their own id. */
export function sessionsRouter(service: SessionsService, accessTokens: AccessTokens): Router {
  const router = Router();
  const auth = requireAuth(accessTokens);

  router.get('/projects/:id/sessions', auth, async (req, res) => {
    const query = parseInput(sessionQuerySchema, req.query);
    res.set('Cache-Control', 'no-store');
    res.json(await service.listSessions(currentUserId(req), String(req.params.id), query));
  });

  router.get('/sessions/:id', auth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await service.getSession(currentUserId(req), String(req.params.id)));
  });

  router.delete('/sessions/:id', auth, async (req, res) => {
    await service.deleteSession(currentUserId(req), String(req.params.id));
    res.status(204).end();
  });

  router.get('/sessions/:id/chunks', auth, async (req, res) => {
    const { after } = parseInput(chunkQuerySchema, req.query);
    // The answer contains links that work without a login.
    res.set('Cache-Control', 'no-store');
    res.json(await service.listChunks(currentUserId(req), String(req.params.id), after));
  });

  return router;
}
