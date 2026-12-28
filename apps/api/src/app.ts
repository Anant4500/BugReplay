import type { PrismaClient } from '@bugreplay/db';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { handleError } from './middleware/error-handler.ts';
import type { LimiterStore } from './middleware/rate-limit.ts';
import { createAccessTokens } from './modules/auth/access-token.ts';
import { authRouter } from './modules/auth/auth.route.ts';
import { createAuthService } from './modules/auth/auth.service.ts';
import { healthRouter } from './modules/health/health.route.ts';
import type { HealthChecks } from './modules/health/health.service.ts';
import { createProjectAccess } from './modules/projects/project-access.ts';
import { projectsRouter } from './modules/projects/projects.route.ts';
import { createProjectsService } from './modules/projects/projects.service.ts';

export interface AppOptions {
  webOrigin: string;
  jwtSecret: string;
  prisma: PrismaClient;
  healthChecks: HealthChecks;
  limiterStore: LimiterStore;
  /** Tests use a low value to stay fast. */
  bcryptCost?: number;
}

/** Builds the app without opening a port or a connection, so tests can use it directly. */
export function createApp(options: AppOptions): Express {
  const { webOrigin, jwtSecret, prisma, healthChecks, limiterStore, bcryptCost = 12 } = options;
  const accessTokens = createAccessTokens(jwtSecret);
  const authService = createAuthService({ prisma, accessTokens, bcryptCost });
  const projectsService = createProjectsService(prisma, createProjectAccess(prisma));

  const app = express();
  app.use(helmet());

  // Dashboard routes accept one exact origin. Ingest (M4) will get its own open rule.
  const dashboardCors = cors({ origin: webOrigin, credentials: true });
  app.use('/health', dashboardCors, healthRouter(healthChecks));
  app.use(
    '/api/auth',
    dashboardCors,
    authRouter({ webOrigin, service: authService, accessTokens, limiterStore }),
  );
  app.use(
    '/api/projects',
    dashboardCors,
    projectsRouter({ service: projectsService, accessTokens, limiterStore }),
  );

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(handleError);
  return app;
}
