import cors from 'cors';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import { healthRouter } from './modules/health/health.route.ts';
import type { HealthChecks } from './modules/health/health.service.ts';

interface AppOptions {
  webOrigin: string;
  healthChecks: HealthChecks;
}

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  console.error(error);
  if (res.headersSent) {
    next(error);
    return;
  }
  // The details stay in the server log. Clients only get a general message.
  res.status(500).json({ error: 'Internal server error' });
};

/** Builds the app without opening a port or a connection, so tests can use it directly. */
export function createApp({ webOrigin, healthChecks }: AppOptions): Express {
  const app = express();
  app.use(helmet());

  // Dashboard routes accept one exact origin. Ingest (M4) will get its own open rule.
  const dashboardCors = cors({ origin: webOrigin, credentials: true });
  app.use('/health', dashboardCors, healthRouter(healthChecks));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(handleError);
  return app;
}
