import type { PrismaClient } from '@bugreplay/db';
import type { ChunkStorage } from '@bugreplay/storage';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { QueueDeletion } from './lib/cleanup-queue.ts';
import type { QueueErrors } from './lib/error-queue.ts';
import type { QueuePasswordEmail } from './lib/password-queue.ts';
import { handleError } from './middleware/error-handler.ts';
import type { LimiterStore } from './middleware/rate-limit.ts';
import { createAccessTokens } from './modules/auth/access-token.ts';
import { authRouter } from './modules/auth/auth.route.ts';
import { createAuthService } from './modules/auth/auth.service.ts';
import { createPasswordService } from './modules/auth/password.service.ts';
import { errorsRouter } from './modules/errors/errors.route.ts';
import { createErrorsService } from './modules/errors/errors.service.ts';
import { healthRouter } from './modules/health/health.route.ts';
import type { HealthChecks } from './modules/health/health.service.ts';
import { defaultIngestLimits, type IngestLimits } from './modules/ingest/ingest-limits.ts';
import type { IngestUsage } from './modules/ingest/ingest-usage.ts';
import { ingestRouter } from './modules/ingest/ingest.route.ts';
import { createIngestService } from './modules/ingest/ingest.service.ts';
import { createOverviewService } from './modules/projects/overview.service.ts';
import { createProjectAccess } from './modules/projects/project-access.ts';
import { projectsRouter } from './modules/projects/projects.route.ts';
import { createProjectsService } from './modules/projects/projects.service.ts';
import { createRecordingReader } from './modules/sessions/recording-reader.ts';
import { createSaveBatch } from './modules/sessions/save-batch.ts';
import { sessionsRouter } from './modules/sessions/sessions.route.ts';
import { createSessionsService } from './modules/sessions/sessions.service.ts';
import { demoRouter } from './modules/share/demo.route.ts';
import { shareRouter } from './modules/share/share.route.ts';
import { createShareService } from './modules/share/share.service.ts';

export interface AppOptions {
  webOrigin: string;
  jwtSecret: string;
  prisma: PrismaClient;
  storage: ChunkStorage;
  queueErrors: QueueErrors;
  queueDeletion: QueueDeletion;
  queuePasswordEmail: QueuePasswordEmail;
  healthChecks: HealthChecks;
  limiterStore: LimiterStore;
  ingestUsage: IngestUsage;
  ingestLimits?: IngestLimits;
  /** The project of the demo shop. Without it, visitors cannot open their own replay. */
  demoProjectKey?: string | undefined;
  /** If false, only the person who runs the server can create accounts. Default: true. */
  isRegistrationOpen?: boolean;
  /** The number of proxies before the API, whose word about the visitor's address is trusted. */
  trustProxyHops?: number;
  /** Tests use a low value to stay fast. */
  bcryptCost?: number;
}

/** Builds the app without opening a port or a connection, so tests can use it directly. */
export function createApp(options: AppOptions): Express {
  const { webOrigin, jwtSecret, prisma, storage, healthChecks } = options;
  const { limiterStore, ingestUsage, queueErrors, queueDeletion } = options;
  const { ingestLimits = defaultIngestLimits, bcryptCost = 12, demoProjectKey } = options;
  const accessTokens = createAccessTokens(jwtSecret);
  const authService = createAuthService({
    prisma,
    accessTokens,
    bcryptCost,
    isRegistrationOpen: options.isRegistrationOpen ?? true,
  });
  const passwords = createPasswordService({
    prisma,
    auth: authService,
    bcryptCost,
    queuePasswordEmail: options.queuePasswordEmail,
  });
  const access = createProjectAccess(prisma);
  const projectsService = createProjectsService(prisma, access, queueDeletion);
  const reader = createRecordingReader(prisma, storage);
  const sessionsService = createSessionsService(prisma, access, reader, queueDeletion);
  const shareService = createShareService(prisma, access, reader, demoProjectKey);

  const app = express();
  app.set('trust proxy', options.trustProxyHops ?? 0);
  app.use(helmet());

  // Recordings come from any website, so every page may read the answers, refusals included. If the
  // browser hid a refusal, the SDK would think the connection failed and try again forever.
  // No cookies are allowed here. The project's own list decides which websites are accepted.
  app.use(
    '/ingest',
    cors({ origin: '*', methods: ['POST'], maxAge: 86_400 }),
    ingestRouter({
      service: createIngestService({
        prisma,
        usage: ingestUsage,
        limits: ingestLimits,
        saveBatch: createSaveBatch(prisma, storage),
        queueErrors,
      }),
      limits: ingestLimits,
      limiterStore,
    }),
  );

  // Dashboard routes accept one exact origin.
  app.use(['/health', '/api'], cors({ origin: webOrigin, credentials: true }));
  app.use('/health', healthRouter(healthChecks));
  // Answers contain private data, tokens and links that work without a login. Nobody may keep a copy.
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(
    '/api/auth',
    authRouter({ webOrigin, service: authService, passwords, accessTokens, limiterStore }),
  );
  app.use(
    '/api/projects',
    projectsRouter({
      service: projectsService,
      overview: createOverviewService(prisma, access),
      accessTokens,
      limiterStore,
    }),
  );
  app.use('/api', sessionsRouter(sessionsService, accessTokens));
  app.use('/api', shareRouter({ service: shareService, accessTokens, limiterStore }));
  if (demoProjectKey) app.use('/api/demo', demoRouter(shareService, limiterStore));
  app.use('/api', errorsRouter(createErrorsService(prisma, access), accessTokens));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(handleError);
  return app;
}
