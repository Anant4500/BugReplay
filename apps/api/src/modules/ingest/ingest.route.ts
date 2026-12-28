import { GZIP_PARAM, KEY_PARAM, MAX_BODY_BYTES } from '@bugreplay/shared';
import express, { Router, type Request, type RequestHandler } from 'express';
import { createIngestLimiters, type LimiterStore } from '../../middleware/rate-limit.ts';
import type { IngestLimits } from './ingest-limits.ts';
import type { IngestService } from './ingest.service.ts';

declare module 'express-serve-static-core' {
  interface Request {
    ingestProjectId?: string;
  }
}

interface IngestRouterOptions {
  service: IngestService;
  limits: IngestLimits;
  limiterStore: LimiterStore;
}

function projectIdOf(req: Request): string {
  if (!req.ingestProjectId) throw new Error('The project key was not checked');
  return req.ingestProjectId;
}

/** Anyone can call this, so the checks run from the cheapest to the most expensive. */
export function ingestRouter({ service, limits, limiterStore }: IngestRouterOptions): Router {
  const limiters = createIngestLimiters(limiterStore, limits, projectIdOf);
  const router = Router();

  const authorize: RequestHandler = async (req, _res, next) => {
    req.ingestProjectId = await service.authorize(req.query[KEY_PARAM], req.get('origin'));
    next();
  };
  const checkDailyLimit: RequestHandler = async (req, _res, next) => {
    await service.checkDailyLimit(projectIdOf(req));
    next();
  };

  router.post(
    '/v1/batch',
    limiters.perAddress,
    authorize,
    limiters.perProject,
    checkDailyLimit,
    // The SDK's own flag says whether the body is compressed. Letting Express unzip it because of a
    // header would skip our size cap.
    express.raw({ type: () => true, limit: MAX_BODY_BYTES, inflate: false }),
    async (req, res) => {
      const body: unknown = req.body;
      await service.receive({
        projectId: projectIdOf(req),
        body: Buffer.isBuffer(body) ? body : Buffer.alloc(0),
        isCompressed: req.query[GZIP_PARAM] === '1',
        userAgent: req.get('user-agent'),
      });
      res.status(202).end();
    },
  );

  return router;
}
