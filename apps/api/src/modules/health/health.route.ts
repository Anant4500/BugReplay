import { Router } from 'express';
import { getHealth, type HealthChecks } from './health.service.ts';

export function healthRouter(checks: HealthChecks): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const health = await getHealth(checks);
    res.set('Cache-Control', 'no-store');
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  });
  return router;
}
