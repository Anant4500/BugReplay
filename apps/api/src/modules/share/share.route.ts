import { chunkQuerySchema, createShareSchema } from '@bugreplay/shared';
import { json, Router, type Request } from 'express';
import { parseInput } from '../../lib/parse-input.ts';
import { createShareLimiter, type LimiterStore } from '../../middleware/rate-limit.ts';
import { currentUserId, requireAuth } from '../../middleware/require-auth.ts';
import type { AccessTokens } from '../auth/access-token.ts';
import type { ShareService } from './share.service.ts';

interface ShareRouterOptions {
  service: ShareService;
  accessTokens: AccessTokens;
  limiterStore: LimiterStore;
}

/**
 * The link's secret comes in the Authorization header: "Share <token>". Addresses are written to the
 * logs of servers and proxies, so it must never be part of one.
 */
const shareToken = (req: Request) =>
  /^Share ([\w-]+)$/i.exec(req.get('authorization') ?? '')?.[1] ?? '';

export function shareRouter({ service, accessTokens, limiterStore }: ShareRouterOptions): Router {
  const router = Router();
  const auth = requireAuth(accessTokens);
  const limiter = createShareLimiter(limiterStore);

  router.post('/sessions/:id/share', auth, json(), async (req, res) => {
    const { days } = parseInput(createShareSchema, req.body);
    // The answer contains the secret.
    res.set('Cache-Control', 'no-store');
    res
      .status(201)
      .json(await service.createShare(currentUserId(req), String(req.params.id), days));
  });

  router.delete('/sessions/:id/share', auth, async (req, res) => {
    await service.stopShare(currentUserId(req), String(req.params.id));
    res.status(204).end();
  });

  router.get('/shared', limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await service.getShared(shareToken(req)));
  });

  router.get('/shared/chunks', limiter, async (req, res) => {
    const { after } = parseInput(chunkQuerySchema, req.query);
    res.set('Cache-Control', 'no-store');
    res.json(await service.listSharedChunks(shareToken(req), after));
  });

  return router;
}
