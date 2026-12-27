import type { HealthResponse, ServiceStatus } from '@bugreplay/shared';

export type HealthChecks = Record<keyof HealthResponse['checks'], () => Promise<unknown>>;

const CHECK_TIMEOUT_MS = 2000;

/** Runs one check. A service that hangs counts as down, so /health always answers. */
async function runCheck(check: () => Promise<unknown>, timeoutMs: number): Promise<ServiceStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<ServiceStatus>((resolve) => {
    timer = setTimeout(() => resolve('down'), timeoutMs);
  });
  const result = check().then(
    (): ServiceStatus => 'up',
    (): ServiceStatus => 'down',
  );
  try {
    return await Promise.race([result, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth(
  checks: HealthChecks,
  timeoutMs = CHECK_TIMEOUT_MS,
): Promise<HealthResponse> {
  const [database, redis, storage] = await Promise.all([
    runCheck(checks.database, timeoutMs),
    runCheck(checks.redis, timeoutMs),
    runCheck(checks.storage, timeoutMs),
  ]);
  const healthy = database === 'up' && redis === 'up' && storage === 'up';
  return { status: healthy ? 'ok' : 'unavailable', checks: { database, redis, storage } };
}
