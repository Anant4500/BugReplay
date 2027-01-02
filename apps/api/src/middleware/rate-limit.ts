import { createHash } from 'node:crypto';
import { ipKeyGenerator, rateLimit, type Options, type Store } from 'express-rate-limit';
import type { Request } from 'express';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import type { Redis } from 'ioredis';
import { AppError } from '../lib/app-error.ts';
import { currentUserId } from './require-auth.ts';

/** Gives each limiter its own counters. */
export type LimiterStore = (name: string) => Store;

const MINUTE = 60_000;

/** Counters live in Redis, so all API servers share them and a restart does not reset them. */
export function redisLimiterStore(redis: Redis, prefix = 'rate-limit'): LimiterStore {
  return (name) =>
    new RedisStore({
      prefix: `${prefix}:${name}:`,
      sendCommand: (command: string, ...args: string[]) =>
        redis.call(command, ...args) as Promise<RedisReply>,
    });
}

const ipKey = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');

/** Hashed so that Redis does not hold a list of email addresses. */
function emailKey(req: Request): string {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const normalised = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return createHash('sha256').update(normalised).digest('hex');
}
const ipAndEmailKey = (req: Request) => `${ipKey(req)}:${emailKey(req)}`;

function createLimiter(store: LimiterStore, name: string, options: Partial<Options>) {
  return rateLimit({
    keyGenerator: ipKey,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...options,
    store: store(name),
    handler: (_req, _res, next) => {
      next(new AppError('rate_limited', 'Too many attempts. Please wait and try again.'));
    },
  });
}

export function createAuthLimiters(store: LimiterStore) {
  return {
    // Only failures count, so normal use never locks anyone out. The first limit slows guessing
    // one account's password. The second slows trying one password on many accounts.
    login: [
      createLimiter(store, 'login-ip', {
        windowMs: 15 * MINUTE,
        limit: 50,
        skipSuccessfulRequests: true,
      }),
      createLimiter(store, 'login-account', {
        windowMs: 15 * MINUTE,
        limit: 10,
        skipSuccessfulRequests: true,
        keyGenerator: ipAndEmailKey,
      }),
    ],
    register: createLimiter(store, 'register', { windowMs: 60 * MINUTE, limit: 20 }),
    // Every page load refreshes once, and an office can share one address.
    refresh: createLimiter(store, 'refresh', { windowMs: 15 * MINUTE, limit: 300 }),
    // The second limit protects one mailbox, whoever asks.
    forgotPassword: [
      createLimiter(store, 'forgot-ip', { windowMs: 60 * MINUTE, limit: 20 }),
      createLimiter(store, 'forgot-account', {
        windowMs: 60 * MINUTE,
        limit: 5,
        keyGenerator: emailKey,
      }),
    ],
    resetPassword: createLimiter(store, 'reset-password', { windowMs: 15 * MINUTE, limit: 30 }),
    // Someone at an unlocked computer must not be able to guess the password.
    changePassword: createLimiter(store, 'change-password', {
      windowMs: 15 * MINUTE,
      limit: 10,
      skipSuccessfulRequests: true,
      keyGenerator: currentUserId,
    }),
  };
}

export function createIngestLimiters(
  store: LimiterStore,
  limits: { perAddressPerMinute: number; perProjectPerMinute: number },
  projectKey: (req: Request) => string,
) {
  return {
    perAddress: createLimiter(store, 'ingest-ip', {
      windowMs: MINUTE,
      limit: limits.perAddressPerMinute,
    }),
    // One project's traffic must not use up the capacity of the others.
    perProject: createLimiter(store, 'ingest-project', {
      windowMs: MINUTE,
      limit: limits.perProjectPerMinute,
      keyGenerator: projectKey,
    }),
  };
}

/** Opening a shared recording takes a few requests, and an office can share one address. */
export function createShareLimiter(store: LimiterStore) {
  return createLimiter(store, 'shared', { windowMs: 15 * MINUTE, limit: 300 });
}

/** Visitors of the demo shop have no account, so each address gets a small number of replays. */
export function createDemoLimiter(store: LimiterStore) {
  return createLimiter(store, 'demo', { windowMs: 15 * MINUTE, limit: 30 });
}

/** Adding members tells the owner whether an email has an account, so it must not be endless. */
export function createMemberLimiter(store: LimiterStore) {
  return createLimiter(store, 'add-member', {
    windowMs: 60 * MINUTE,
    limit: 30,
    keyGenerator: currentUserId,
  });
}
