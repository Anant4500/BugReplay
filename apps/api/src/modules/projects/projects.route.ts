import {
  addMemberSchema,
  alertSettingsSchema,
  createProjectSchema,
  overviewQuerySchema,
  updateProjectSchema,
} from '@bugreplay/shared';
import express, { Router } from 'express';
import { parseInput } from '../../lib/parse-input.ts';
import { createMemberLimiter, type LimiterStore } from '../../middleware/rate-limit.ts';
import { currentUserId, requireAuth } from '../../middleware/require-auth.ts';
import type { AccessTokens } from '../auth/access-token.ts';
import type { OverviewService } from './overview.service.ts';
import type { ProjectsService } from './projects.service.ts';

interface ProjectsRouterOptions {
  service: ProjectsService;
  overview: OverviewService;
  accessTokens: AccessTokens;
  limiterStore: LimiterStore;
}

export function projectsRouter(options: ProjectsRouterOptions): Router {
  const { service, overview, accessTokens, limiterStore } = options;
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // These routes use the access token and never a cookie, so they need no Origin check.
  router.use(requireAuth(accessTokens), express.json({ limit: '20kb' }));

  router.get('/', async (req, res) => {
    res.json({ projects: await service.listProjects(currentUserId(req)) });
  });

  router.post('/', async (req, res) => {
    const { name } = parseInput(createProjectSchema, req.body);
    res.status(201).json(await service.createProject(currentUserId(req), name));
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.getProject(currentUserId(req), req.params.id));
  });

  router.get('/:id/overview', async (req, res) => {
    const { timeZone } = parseInput(overviewQuerySchema, req.query);
    res.json(await overview.getOverview(currentUserId(req), req.params.id, timeZone));
  });

  router.patch('/:id', async (req, res) => {
    const changes = parseInput(updateProjectSchema, req.body);
    res.json(await service.updateProject(currentUserId(req), req.params.id, changes));
  });

  router.delete('/:id', async (req, res) => {
    await service.deleteProject(currentUserId(req), req.params.id);
    res.status(204).end();
  });

  router.patch('/:id/alerts', async (req, res) => {
    const { emailAlerts } = parseInput(alertSettingsSchema, req.body);
    res.json(await service.setEmailAlerts(currentUserId(req), req.params.id, emailAlerts));
  });

  router.post('/:id/rotate-key', async (req, res) => {
    res.json(await service.rotateKey(currentUserId(req), req.params.id));
  });

  router.post('/:id/members', createMemberLimiter(limiterStore), async (req, res) => {
    const { email } = parseInput(addMemberSchema, req.body);
    // The limiter hides the path's type, so read the id as text.
    const projectId = String(req.params.id);
    res.status(201).json(await service.addMember(currentUserId(req), projectId, email));
  });

  router.delete('/:id/members/:userId', async (req, res) => {
    await service.removeMember(currentUserId(req), req.params.id, req.params.userId);
    res.status(204).end();
  });

  return router;
}
