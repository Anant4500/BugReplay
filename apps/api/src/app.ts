import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { handleError } from './middleware/error-handler.ts';
import type { LimiterStore } from './middleware/rate-limit.ts';
import type { AccessTokens } from './modules/auth/access-token.ts';
import { authRouter } from './modules/auth/auth.route.ts';
import type { AuthService } from './modules/auth/auth.service.ts';
import { healthRouter } from './modules/health/health.route.ts';
import type { HealthChecks } from './modules/health/health.service.ts';

export interface AppOptions {
  webOrigin: string;
  healthChecks: HealthChecks;
  authService: AuthService;
  accessTokens: AccessTokens;
  limiterStore: LimiterStore;
}

/** Builds the app without opening a port or a connection, so tests can use it directly. */
export function createApp(options: AppOptions): Express {
  const { webOrigin, healthChecks, authService, accessTokens, limiterStore } = options;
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

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(handleError);
  return app;
}
