import { createDemoReplaySchema } from '@bugreplay/shared';
import { json, Router } from 'express';
import { parseInput } from '../../lib/parse-input.ts';
import { createDemoLimiter, type LimiterStore } from '../../middleware/rate-limit.ts';
import type { ShareService } from './share.service.ts';

/** Lets visitors of the demo shop watch their own visit, without an account. */
export function demoRouter(service: ShareService, limiterStore: LimiterStore): Router {
  const router = Router();
  router.post('/replay', createDemoLimiter(limiterStore), json(), async (req, res) => {
    const { sessionId } = parseInput(createDemoReplaySchema, req.body);
    // The answer contains the secret of a link.
    res.set('Cache-Control', 'no-store');
    res.status(201).json(await service.createDemoShare(sessionId));
  });
  return router;
}
